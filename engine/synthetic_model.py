"""Synthetic-trained next-tick predictor, never a real-world validated model."""
from pathlib import Path
import json
import numpy as np
from integrations.team_risk import features

FEATURE_VERSION = 'team-features-plus-fuel-intensity-v1'

def inputs(environment, state):
    x, eligible = features(environment.model_dump(), state.model_dump())
    fire = np.asarray(state.fire_intensity)
    channels=[]
    for dr in (-1,0,1):
        for dc in (-1,0,1):
            if dr == dc == 0: continue
            padded=np.pad(fire,1)
            channels.append(padded[1+dr:65+dr,1+dc:65+dc])
    x=np.concatenate([x,np.asarray(state.remaining_fuel)[...,None],np.stack(channels,axis=-1)],axis=-1)
    eligible &= (np.asarray(state.remaining_fuel)>0) & (x[...,9]>0)
    return x,eligible

class SyntheticForest:
    risk_meaning = 'SYNTHETIC-trained Random Forest: simulator-surrogate next-10-minute ignition probability on 100 m cells; no real-world validation. No-intervention training.'
    def __init__(self, path='models/synthetic_forest.json'):
        self.artifact=json.loads(Path(path).read_text())
        if self.artifact['feature_version'] != FEATURE_VERSION:
            raise ValueError('incompatible features')
    def __call__(self, environment, state):
        x,eligible=inputs(environment,state)
        result=np.zeros((64,64))
        values=x[eligible]
        if len(values):
            total=np.zeros(len(values))
            for tree in self.artifact['trees']:
                nodes=np.zeros(len(values),dtype=int)
                left=np.asarray(tree['left']); right=np.asarray(tree['right'])
                feature=np.asarray(tree['feature']); threshold=np.asarray(tree['threshold'])
                active=left[nodes]>=0
                while active.any():
                    idx=np.flatnonzero(active); n=nodes[idx]
                    nodes[idx]=np.where(values[idx,feature[n]]<=threshold[n],left[n],right[n])
                    active=left[nodes]>=0
                total += np.asarray(tree['probability'])[nodes]
            result[eligible]=total/len(self.artifact['trees'])
        return result

