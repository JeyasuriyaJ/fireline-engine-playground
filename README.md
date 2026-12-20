# THE FIRELINE — Autonomous Wildfire Simulation & Containment Intelligence

**OOTY HACKS 2026 | MISSION 01**

Offline-capable wildfire simulation, predictive risk interface, autonomous multi-agent firefighting coordination (`astar-adaptive-v4`), and procedural **3D/2D** command-centre dashboard built on a strict **`64 × 64` grid (`100 m/cell`, `10 min/step`)**.

> **Current data honesty note:** Mandatory organiser datasets have **not yet been supplied**. All built-in scenarios, asset overlays, and model training benchmarks are explicitly labelled **synthetic** (see [HACKATHON_READINESS.md](HACKATHON_READINESS.md) and [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)).

## Key Capabilities
- **Physics-based CA engine (`engine/spread.py`):** Elevation, slope, vegetation density, fuel moisture, wind speed/direction, temperature, humidity, barriers, dynamic weather schedules, and paired full-grid RNG draws.
- **Operational constraints (`engine/interventions.py`):** Orthogonal movement, blocked `BURNING`/`NON_BURNABLE` cells, finite onboard capacity, cooldowns, finite depot stock, and `2`-tick temporary containment timers.
- **Coordinated optimisation (`agents/planner.py`):** Fair safe `BASELINE` vs `astar-adaptive-v4` (preventive wetlines, burnout/mop-up awareness, timer standby without double-coverage, LCES retreat, `1.15×` hysteresis, hazard-scored A*, en-route depot reservation, optional vulnerability weighting).
- **Preprocessing & Data/AI audit (`engine/raw_preprocessing.py`, `scripts/train_synthetic_model.py`):** Raw CSV cleaning, explicit unit conversions, spatial/temporal resampling, SHA-256 quality reports, multi-model synthetic evaluation (`logistic_regression`, `random_forest`, `gradient_boosting` vs exact `engine_heuristic` oracle), and live `/api/ai-metadata` panel.
- **3D Forest Command Centre + 2D Fallback (`frontend/`):** React 19, TypeScript, Vite 7, Three.js `0.170.0`, R3F v9, drei v10 — sunlit procedural 3D terrain, instanced conifers/broadleaf/snags, ground-crew-only firefighters, water arcs, A* routes, depot tanks, synthetic asset markers, risk overlay, Top-Down/Iso/Cam controls, automatic 2D WebGL fallback, and synchronized side-by-side Comparison mode.

## Quick Start (Offline)
Double-click **`START_DEMO.cmd`**, then open **`http://127.0.0.1:8001/`**.

The Render service exposes the 3D dashboard and Interactive Sandbox at `/`, the engineering playground at `/playground`, the synthetic-trained planner preview at `/model-preview/`, and the API explorer at `/docs`. The default dashboard uses the heuristic planner risk map. Both prediction sources can be inspected in the dashboard. Training scripts and offline dataset preparation run from the repository.

Or run manually from repo root:
```powershell
# Using pre-installed local venv
.\.venv\Scripts\python.exe -m uvicorn api.demo:app --host 127.0.0.1 --port 8001 --workers 1

# Offline installation from local wheelhouse (Python 3.12)
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --no-index --find-links wheelhouse -r requirements.txt
```

Optional synthetic-trained Random Forest demo:
```powershell
.\.venv\Scripts\python.exe -m uvicorn api.model_demo:app --host 127.0.0.1 --port 8002 --workers 1
```

## Testing & Frontend Build
```powershell
.\.venv\Scripts\python.exe -B -m pytest tests -q -p no:cacheprovider
npm run build --prefix frontend
```

## Documentation Index
- [HACKATHON_READINESS.md](HACKATHON_READINESS.md) — Official PS requirement matrix, verified benchmark results, evidence, and status.
- [DEMO_GUIDE.md](DEMO_GUIDE.md) — Selected demonstration scenarios, exact configs/seeds, and live pitch flow.
- [DATASET_INTEGRATION_GUIDE.md](DATASET_INTEGRATION_GUIDE.md) — Plugging in organiser datasets once released.
- [ARCHITECTURE.md](ARCHITECTURE.md) — System data flow, equations, model selection, and `astar-adaptive-v4` design.
- [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) — Honest technical, data, physics, deployment, and licensing limits.
- [THIRD_PARTY.md](THIRD_PARTY.md) — Upstream contributor sources, SHAs, and licensing notes.
- [docs/STATUS.md](docs/STATUS.md) & [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) — Engineering log and handover history.
