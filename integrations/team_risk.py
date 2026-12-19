"""Read-only inference on aligned engine snapshots. North is at row zero."""
import warnings
import joblib
import numpy as np
import sklearn
from scipy.ndimage import convolve

SHAPE = (64, 64)
BOUNDS = dict(elevation_m=(None,None), slope_deg=(0,90),
              vegetation_density=(0,1), fuel_moisture=(0,1),
              temperature_c=(None,None), humidity_pct=(0,100),
              wind_speed_mps=(0,None), wind_direction_deg=(0,360))
NAMES = tuple(BOUNDS)[:-1] + ('from_sin','from_cos','burning_fraction','wind_exposure')
TARGET = 'unburned_to_burning_10min_100m'
_model = None

def prepare_environment(raw_data):
    """Accept ONLY already aligned fields in contract units. Fail on unknown coverage."""
    mask = np.asarray(raw_data['burnable_mask'])
    if mask.shape != SHAPE or mask.dtype.kind != 'b':
        raise ValueError('burnable_mask must be a 64x64 boolean grid')
    out = {'burnable_mask': mask.copy()}
    for name, (lo,hi) in BOUNDS.items():
        a = np.array(raw_data[name], dtype=float, copy=True)
        if a.shape != (SHAPE if name in tuple(BOUNDS)[:4] else ()):
            raise ValueError('Wrong dimensions: '+name)
        if (not np.isfinite(a).all() or (lo is not None and (a<lo).any())
                or (hi is not None and (a>hi).any())):
            raise ValueError('Missing or invalid '+name)
        out[name] = a if a.ndim else a.item()
    out['wind_direction_deg'] %= 360
    return out

def features(environment, state):
    e = prepare_environment(environment)
    s = np.asarray(state['cell_states'])
    if s.shape != SHAPE or not np.isin(s,range(5)).all():
        raise ValueError('Invalid cell_states')
    eligible = (s == 0) & e['burnable_mask']
    fire = ((s == 1) & e['burnable_mask']).astype(float)
    angle = np.deg2rad(e['wind_direction_deg'])
    sn,cs = np.sin(angle),np.cos(angle)
    r,c = np.mgrid[-1:2,-1:2]
    dist = np.hypot(r,c)
    # Convolution offsets point from the burning source to the destination.
    downwind = np.maximum(0,(r*cs-c*sn)/np.maximum(1,dist))
    neighbours = convolve(fire,(dist>0).astype(float),mode='constant')/8
    exposure = convolve(fire,downwind,mode='constant')/3 * min(e['wind_speed_mps']/10,1)
    values = [e[k] for k in NAMES[:7]] + [sn,cs,neighbours,exposure]
    return np.stack([np.broadcast_to(v,SHAPE) for v in values],axis=-1), eligible

def components(x):
    return dict(vegetation=.20*x[...,2], dryness=.20*(1-x[...,3]),
                heat=.10*np.clip(x[...,4]/45,0,1),
                dry_air=.10*(1-x[...,5]/100), slope=.05*x[...,1]/90,
                nearby_fire=.20*x[...,9], downwind=.15*x[...,10])

def heuristic(x):
    return np.clip(sum(components(x).values()),0,1)

def mode():
    return 'heuristic' if _model is None else _model['name']

def load_model(path):
    """Only load trusted local artifacts. Passing None selects fallback."""
    global _model
    _model = None
    if path is None:
        return False
    try:
        m = joblib.load(path)
        if (m['schema'] != NAMES or m['target'] != TARGET or
            m['version'] != sklearn.__version__ or m['name'] not in ('logistic','forest')
            or not np.array_equal(m['pipeline'].classes_,[0,1])
            or m['pipeline'].n_features_in_ != len(NAMES)):
            raise ValueError('model contract mismatch')
        _model = m
        return True
    except Exception as exc:
        warnings.warn(f'Heuristic active. Cannot load model: {exc}',RuntimeWarning)
        return False

def predict_risk(environment_data, simulation_state):
    global _model
    x,ok = features(environment_data,simulation_state)
    result = np.zeros(SHAPE)
    if not ok.any():
        return result
    if _model is not None:
        try:
            p = _model['pipeline'].predict_proba(x[ok])[:,1]
            if p.shape != (int(ok.sum()),) or not np.all((p>=0)&(p<=1)):
                raise ValueError('invalid prediction')
            result[ok] = p
            return result
        except Exception as exc:
            _model = None
            warnings.warn(f'Inference failed. Heuristic active: {exc}',RuntimeWarning)
    result[ok] = heuristic(x[ok])
    return result

def explain(environment_data, simulation_state, row, column):
    x,ok = features(environment_data,simulation_state)
    if not (0<=row<64 and 0<=column<64):
        raise ValueError('Outside grid')
    if not ok[row,column]:
        return {'excluded':True}
    if _model is None:
        return {'local_score_contributions':components(x[row,column])}
    est = _model['pipeline'][-1]
    if hasattr(est,'coef_'):
        z = _model['pipeline'][:-1].transform(x[row,column][None,:])[0]
        return {'local_log_odds':dict(zip(NAMES,z*est.coef_[0])),
                'intercept':float(est.intercept_[0])}
    return {'global_impurity_importance':dict(zip(NAMES,est.feature_importances_))}
