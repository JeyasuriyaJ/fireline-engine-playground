# PRESENTATION_VERIFICATION.md — Slide-by-Slide Verification Audit

**Deck Audited:** `FIRELINE – Wildfire Simulation and Containment Intelligence.pptx` (7 slides)  
**Problem Statements:** `PS1_THE_FIRELINE.pdf` & `PS1_THE_WIND_SHIFT_12th_Hour_Mission.pdf`  
**Repository State:** Local branch `integration/3d-frontend` (uncommitted, nothing pushed/deployed)  
**Live Server:** `http://127.0.0.1:8001/` (`api.demo:app`, `astar-adaptive-v4`)

---

## 1. Slide-by-Slide Evidence Matrix

| Slide | Exact Claim | Implementation / File | Backend Endpoint | Actual Data Source | Automated / Live Evidence | Status |
|---:|---|---|---|---|---|---|
| **1** | World / India / Tamil Nadu wildfire statistics & pain points | N/A (external context citations `[1]–[3]`) | N/A | External public reports (not in repo) | Not stored or computed in codebase | **RESEARCH ONLY** |
| **2** | Stochastic spread on `64×64` grid, `100 m/cell`, `10 min` step | `shared/contracts.py:6-8`, `engine/spread.py` | `POST /api/simulations`, `/step` | **SYNTHETIC** presets | `136/136` pytest passed; live verified | **WORKING** |
| **2** | Risk-aware multi-agent planning under finite crew/water/depot limits | `agents/planner.py`, `engine/interventions.py` | `POST /api/simulations/{id}/step` | **SYNTHETIC** presets | `test_demo.py`, `test_engine.py`, live verified | **WORKING** |
| **2** | Paired baseline vs optimised strategies on identical scenarios | `engine/benchmark.py`, `api/main.py` | `POST /api/compare` | **SYNTHETIC** presets | Persisted 16-pair JSON verified | **WORKING** |
| **2** | Offline local API + built static frontend | `START_DEMO.cmd`, `wheelhouse/`, `frontend/dist/` | `/` (`frontend/dist`) | Local disk (`33` cp312 wheels) | `0` runtime external URLs; `wheelhouse/` verified | **WORKING** |
| **2** | Interactive 3D/2D decision dashboard & concept visual | `frontend/src/components/simulation/three/`, `SimulationMap.tsx` | `/` | Live backend responses | Note: slide image is a concept render, not live screenshot | **WORKING** |
| **3** | NASA FIRMS / FSI & FlamMap / FARSITE comparison | N/A (literature comparison) | N/A | External docs `[2],[5],[6]` | Qualitative positioning | **RESEARCH ONLY** |
| **3** | `32 held-out matches`: `11.11%` less burned, `17.58%` less suppressant, `5 vs 2` contained, `+2.51%` travel | **No persisted 32-pair JSON in `docs/`** | `POST /api/compare` (capped at `160` run-steps) | Ephemeral synthetic run | Only 16-pair `docs/team_planner_benchmark_results.json` is persisted (`1049→839 ha`, `+20.02%`, `3→4/16`, `231→188`, `25900→20500 m`) | **NOT VERIFIED** *(unpersisted)* |
| **4** | Pipeline `01–05`: CSV validation, units, missing values, circular wind, resample | `engine/raw_preprocessing.py`, `engine/preprocessing.py` | `GET /api/ai-metadata` | **SYNTHETIC** audit report (`docs/preprocessing_report_synthetic.json`) | `test_raw_preprocessing.py` passed (`H-1` caveat: out-of-range `slope_deg` under `missing_policy="reject"` bypasses guard) | **PARTIAL** |
| **4** | Stochastic CA + optional fitted model; `64×64` risk grid | `engine/spread.py`, `engine/risk.py`, `engine/synthetic_model.py` | `GET /api/simulations/{id}/risk-comparison` | Physics heuristic (default); synthetic RF JSON (opt-in) | Live verified; default is heuristic, not trained ML | **WORKING** |
| **4** | Adaptive A* v4, crew/depot capacity, hazard scoring | `agents/planner.py` (`astar-adaptive-v4`) | `POST /api/simulations/{id}/step` | Live backend state | `136/136` pytest passed; live verified | **WORKING** |
| **4** | `LR 0.4344`, `RF 0.4301`, `GB 0.4105`, `heuristic 0.4545` (synthetic test PR-AUC) | `scripts/train_synthetic_model.py`, `models/synthetic_model_report.json` | `GET /api/ai-metadata` | **SYNTHETIC** engine transitions | Exact match verified to 4 decimals (note: LR selected, RF exported as JSON) | **WORKING** *(Synthetic only)* |
| **4** | Tech stack: `Python 3.12, NumPy, Pandas, SciPy, scikit-learn, joblib, portable JSON` | `requirements.txt` | N/A | Local venv | **`pandas` NOT imported anywhere in repo**; **`joblib` only in unused `integrations/team_risk.py`**; `sklearn` used in training scripts only | **PARTIAL** |
| **4** | Frontend stack: `React 19, TypeScript, Vite, Tailwind CSS, Three.js, R3F, Drei, Recharts` | `frontend/package.json` | N/A | Local `node_modules` | Exact versions verified: React `19.2.0`, TS `5.9.3`, Vite `7.2.2`, Tailwind `3.4.17`, Three `0.170.0`, R3F `9.1.2`, Drei `10.0.6`, Recharts `2.15.0` | **WORKING** |
| **5** | TAM / SAM / SOM (`₹1.80 cr`, `₹35 lakh`, `₹5 lakh`) & B2G model | N/A (business model assumption) | N/A | Illustrative estimate | Clearly labelled illustrative; no paying customers | **RESEARCH ONLY** |
| **6** | Risks & Mitigations table (missing organiser data, mismatch, physics, trade-offs, offline, liability) | Documented in `KNOWN_LIMITATIONS.md`, `THIRD_PARTY.md`, `FINAL_INDEPENDENT_REVIEW.md` | N/A | Audit findings | Accurate and honest | **WORKING** |
| **6** | `128 tests passed (team audit)` | `tests/` | N/A | Pytest | **Outdated (now better):** **`136 passed, 1 warning in 43.99s`** (includes `8` new Wind Shift tests) | **WORKING** *(update count to 136)* |
| **7** | Reference `[9] github.com/JeyasuriyaJ/fireline-engine-playground` | Local branch `integration/3d-frontend` | N/A | Local Git | **Not pushed** — public GitHub / Render site still holds older code | **PARTIAL** |
| **7** | Reference `[12] Member 2 public-data experiments` (`ml/public/RESULTS.md`) | `docs/ot_hourly_results.json` (separate 60-min check) | N/A | External historical datasets | Quarantined from `100 m / 10 min` live simulator | **RESEARCH ONLY** |

---

## 2. Backend Integration Verification
- **Frontend API target:** Same-origin `/api/*` (`window.location.origin`; Vite dev proxy `http://127.0.0.1:8001`). **Zero** references to `onrender.com` or `mockSimulation` in `frontend/src` or `frontend/dist`.
- **Disconnected safety:** Stopping port `8001` causes clean connection failure (`Disconnected`), zero silent fallback to dummy data.
- **Data provenance:** All terrain, slope, vegetation, moisture, weather, ignition, vulnerability layers, and ML training labels are **SYNTHETIC**. Mandatory organiser datasets are **NOT AVAILABLE** yet.

---

## 3. Wind Shift 12th-Hour Challenge Verification
Verified end-to-end across code, `tests/test_wind_shift.py` (`8/8` passed), `docs/wind_shift_benchmark_results.json`, and live browser QA (`0` console/WebGL/network errors):
- Simultaneous wind reversal (`270° → 90°`), speed increase (`4.0 → 8.5 m/s`), permanent failure of `F2` (`available=False`, blocked from move/suppress/refill, red `X` / `FAILED` badge in 3D & 2D), and secondary ignition `[22, 44]` — **without restarting**.
- Burned areas, consumed resources, agent positions (no teleport), timers, and depot stocks preserved.
- BFS connected-component fire-front tracking (`engine/fire_fronts.py`), immediate risk cache invalidation, and measured monotonic replanning latency (**avg `111.3 ms`** across 6 seeds).
- Fair Snapshot & Fork comparison (`POST /api/wind-shift/compare`) clones exact NumPy `bit_generator.state`.

---

## 4. Critical Corrections Recommended Before Presenting
1. **Slide 3:** Either persist the 32-pair held-out JSON artifact in `docs/` **or** cite the persisted 16-pair benchmark (`docs/team_planner_benchmark_results.json`: `1049→839 ha`, `+20.02%`, `3→4/16` contained, `231→188` water, `25900→20500 m` travel).
2. **Slide 4:** Remove `Pandas` from the active stack (unimported anywhere) and note `scikit-learn`/`joblib` are offline training/optional utilities — **Physics-based heuristic** is the active runtime predictor.
3. **Slide 6:** Update **`128 tests passed`** → **`136 tests passed`**.
4. **Slide 7:** Note local demo (`http://127.0.0.1:8001/`) runs newer code than the unpushed public Render/GitHub link.
5. **Known defect reminder (`H-1`):** `engine/raw_preprocessing.py` silently imputes out-of-range cell values under `missing_policy="reject"` (disclose or fix post-freeze).

---

## 5. Recommended New Slide: **12th-Hour Challenge — THE WIND SHIFT**
- **Scenario:** Step `5` simultaneous disruption — Wind `W 4.0 → E 8.5 m/s`, **Unit `F2` permanently offline**, Secondary ignition **`[22, 44]`**, finite depot stock (`8`).
- **Guarantees:** In-place mutation (zero restart), burned/consumed state preserved, failed unit locked, exact RNG-paired Snapshot & Fork comparison (`Original` vs `Dynamically Adapted`).
- **Measured Results (`6` paired seeds, `docs/wind_shift_benchmark_results.json`):**
  - **Avg Replanning Latency:** **`111.3 ms`** (`time.perf_counter()`, range `106.6–114.9 ms`).
  - **Simulated Crew Hazard:** **`416.7 → 371.2 idx` (`+10.9%` lower exposure, `5/6` seeds improved)**.
  - **Post-Disruption Additional Burned:** **`2,321 → 2,360 ha` (`-1.68%`, `4W / 2L` — honest trade-off driven by `s=9`)**.
  - **Post-Disruption Water / Travel:** `69 → 68` units · `7,800 → 9,900 m` (`-26.9%` due to hazard-avoiding detours).
  - **Containment:** `0/6` within 20 steps under extreme `8.5 m/s` dry escalation (timeouts NOT counted as contained).
