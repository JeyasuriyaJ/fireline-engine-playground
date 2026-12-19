# DATASET_INTEGRATION_GUIDE.md

Guide for integrating official organiser datasets (or supplementary historical datasets) into **THE FIRELINE** once files are supplied. **No organiser schema is assumed or invented.**

## 1. Where to Place Organiser Files
Create an ignored local folder outside `external-review/`:
- `data/organiser/raw/` — original unmodified files (never overwrite).
- `data/organiser/processed/` — generated `ProcessedDataset` JSON fragments and audit reports.
- `data/organiser/manifest.json` — explicit provenance and unit declarations.

*(Clearly distinguish `category`: `"organiser"` only for verified official files; use `"historical"` for public archives and `"synthetic"` for artificial fixtures.)*

## 2. Inspecting the Supplied Schema
Before mapping any column or raster band:
1. Inventory file formats (CSV, GeoTIFF, NetCDF, JSON, NPZ), CRS/projection, pixel resolution, spatial extent, north direction, timestamps, and UTC offsets.
2. Check sentinel/missing codes (e.g., `-9999`, `NaN`, cloud masks), duplicate keys, unit definitions, and label meaning (initial ignition vs cumulative footprint vs active fire).
3. Record licensing, redistribution rights, and known gaps.

## 3. Required Target Contract (`64 × 64`, `100 m/cell`, `10 min/step`)
| Field | Canonical Unit | Valid Range |
|---|---|---|
| `elevation_m` | `m` | Finite float |
| `slope_deg` | `degree` | `[0, 90]` |
| `vegetation_density` | `fraction` | `[0, 1]` |
| `fuel_moisture` | `fraction` | `[0, 1]` |
| `burnable_mask` | `bool` | `true` / `false` |
| `temperature_c` | `degC` | Finite float |
| `humidity_pct` | `percent` | `[0, 100]` |
| `wind_speed_mps` | `m/s` | `>= 0` |
| `wind_direction_deg` | `degree_from_north_meteorological` (FROM direction) | `[0, 360)` |

Supported explicit conversions in `engine/raw_preprocessing.py`:
- Temperature: `degF` / `K` → `degC`
- Wind speed: `km/h` / `mph` → `m/s`
- Elevation: `ft` → `m`
- Vegetation density / fuel moisture: `percent` → `fraction`

*(If organiser files arrive as GeoTIFF/NetCDF/NPZ rather than CSV, add a small format-reader producing the same CSV columns or passing aligned arrays straight into `ProcessedDataset`.)*

## 4. Spatial & Temporal Alignment Rules
- Target grid: **north-up `64 × 64` at `100 m/cell` (`6.4 × 6.4 km`)** — `[row, col]`.
- Resampling (`--mode raw`): continuous fields use `bilinear` (or `nearest`); `burnable_mask` always uses `nearest`. **Coarse sources (e.g., 1 km satellite data) never create genuine 100 m detail — log assumptions explicitly.**
- Temporal step: contiguous **10-minute intervals** with explicit UTC offsets. Gaps within `max_temporal_gap_minutes` interpolate linearly (circular shortest-arc for wind direction) and are explicitly flagged as interpolated, never observed measurements.

## 5. Preprocessing Commands
```powershell
# Strict mode (already aligned 64x64 CSVs, rejects any missing/conflicting/out-of-range row)
.\.venv\Scripts\python.exe -B -m scripts.preprocess_dataset `
  data\organiser\raw\cells.csv data\organiser\raw\weather.csv `
  data\organiser\manifest.json data\organiser\processed\scenario.json

# Raw mode (cleaning, unit conversion, spatial/temporal resampling + JSON quality report)
.\.venv\Scripts\python.exe -B -m scripts.preprocess_dataset `
  data\organiser\raw\cells.csv data\organiser\raw\weather.csv `
  data\organiser\manifest.json data\organiser\processed\scenario.json `
  --mode raw --options data\organiser\options.json `
  --report data\organiser\processed\report.json
```

## 6. Model Training, Validation & Integration Procedure
1. **Define the exact prediction target** matching the organiser labels (do NOT mix 24 h / 1 h labels with 10 min ignition!).
2. **Split by event / space / time** (no random pixel splits — prevent leakage).
3. Adapt `scripts/train_synthetic_model.py` (or create `scripts/train_organiser_model.py`) to compare Logistic Regression, Random Forest, and Gradient Boosting against a simple baseline. Select by **validation PR-AUC / Brier** (threshold from validation F1) and export portable numeric JSON (no untrusted pickle/joblib).
4. **Validate offline** with `pytest tests/test_synthetic_model.py` pattern: shape `(64, 64)`, finite `[0, 1]`, zero on ineligible cells, latency, and run-level metrics (Precision, Recall, F1, ROC-AUC, PR-AUC, Brier, log loss, confusion matrix, calibration bins).
5. **Plug into `api/demo.py`** via `create_team_app(build_planner, predictor_builder=..., predictor_config_id=..., planner_config_id=PLANNER_ID)`.
6. **Verify planner comparison** by re-running `engine.benchmark.compare` (baseline vs `astar-adaptive-v4`) under the new predictor.
7. **Fallback procedure:** `engine/risk.py` automatically rejects invalid/corrupt/NaN/wrong-shape outputs or exceptions and falls back to the clearly labelled `heuristic` engine conditional probability without stopping the run.
