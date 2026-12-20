"""Offline, single-process API for Fireline simulation runs."""
from dataclasses import dataclass, field
from threading import Lock, RLock
from pathlib import Path
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from api.schemas import (
    ActionRejection, CompareRequest, CompareResponse, CreateSimulationRequest, DisruptRequest,
    ForecastRequest, ForecastResponse, MetricsResponse, ScenarioRequest, SimulationResponse, StepRequest,
    WeatherUpdateRequest, WindShiftCompareRequest,
)
from engine.datasets import DatasetProvenance, ProcessedDataset, synthetic_processed_fixture
from engine.disruption import (
    DisruptionRecord, DuplicateDisruptionError, ReplanningLatency, WindShiftForkResponse,
    apply_disruption_and_replan, run_wind_shift_comparison,
)
from engine.fire_fronts import FireFront, identify_fire_fronts
from engine.benchmark import PlannerFactory, PredictorFactory, compare
from engine.forecast import forecast
from engine.planning import PlanningError, advance_with_planner
from engine.risk import RiskResult, predict_risk
from engine.scenario_loader import BuiltScenario, build_scenario
from engine.scenarios import PRESET_IDS, create_scenario
from engine.spread import SpreadEngine
from engine.vulnerability import (
    compute_safety_metrics, compute_step_hazard, synthetic_settlement_layer,
)
from shared.contracts import (
    CELL_METRES, ActionPlanner, ActionType, AgentAction, CellState, Coordinate, GRID_SIZE,
    RiskPredictor, RunStatus, Weather,
)


def _ignited_coords(state) -> set[Coordinate]:
    return {
        (r, c)
        for r in range(GRID_SIZE)
        for c in range(GRID_SIZE)
        if state.cell_states[r][c] in (CellState.BURNING, CellState.BURNED)
    }


@dataclass
class Run:
    request: CreateSimulationRequest
    built: BuiltScenario
    planner: ActionPlanner | None
    predictor: RiskPredictor | None
    lock: RLock = field(default_factory=RLock)
    risk_step: int | None = None
    risk: RiskResult | None = None
    applied_actions: list[AgentAction] = field(default_factory=list)
    agent_distance_m: dict[int, float] = field(default_factory=dict)
    ever_ignited: set[Coordinate] = field(default_factory=set)
    cumulative_hazard: float = 0.0
    preventive_wetlines: int = 0
    reactive_suppressions: int = 0
    applied_event_ids: set[str] = field(default_factory=set)
    disruptions: list[DisruptionRecord] = field(default_factory=list)
    fire_fronts: list[FireFront] = field(default_factory=list)
    last_replanning_latency: ReplanningLatency | None = None

    @property
    def engine(self) -> SpreadEngine:
        return self.built.engine


def create_app(
    planner_factory: PlannerFactory | None = None,
    predictor_factory: PredictorFactory | None = None,
    predictor_config_id: str | None = None,
    planner_config_id: str | None = None,
) -> FastAPI:
    if planner_config_id is not None and not planner_config_id.strip():
        raise ValueError("planner_config_id must be nonempty")
    app = FastAPI(title="Fireline simulation API", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )
    runs: dict[str, Run] = {}
    runs_lock = Lock()
    dashboard = Path(__file__).resolve().parent.parent / "frontend" / "dist"
    if dashboard.is_dir():
        app.mount("/dashboard", StaticFiles(directory=dashboard, html=True), name="dashboard")

    def build_run(request: CreateSimulationRequest) -> Run:
        scenario = ScenarioRequest.model_validate(request.model_dump(exclude={"seed", "strategy"}))
        try:
            built = build_scenario(scenario, request.seed)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        planner = planner_factory(scenario.model_copy(deep=True), request.seed, request.strategy) if planner_factory else None
        predictor = predictor_factory(scenario.model_copy(deep=True), request.seed, request.strategy) if predictor_factory else None
        initial_ignited = _ignited_coords(built.engine.snapshot())
        return Run(request.model_copy(deep=True), built, planner, predictor, ever_ignited=initial_ignited)

    def get_run(simulation_id: str) -> Run:
        with runs_lock:
            run = runs.get(simulation_id)
        if run is None:
            raise HTTPException(status_code=404, detail="Simulation not found")
        return run

    def risk_for_run(run: Run) -> RiskResult:
        step = run.engine.snapshot().step
        if run.risk_step != step or run.risk is None:
            run.risk = predict_risk(run.engine, run.predictor)
            run.risk_step = step
        return run.risk

    def response(simulation_id: str, run: Run) -> SimulationResponse:
        risk = risk_for_run(run)
        snap = run.engine.snapshot()
        alloc_map = {a.agent_id: a.assigned_target for a in run.applied_actions}
        fronts = identify_fire_fronts(
            snap, risk.risk_map, run.request.vulnerability_layer,
            allocated_targets=alloc_map, prev_fronts=run.fire_fronts or None,
        )
        run.fire_fronts = fronts
        safety = compute_safety_metrics(
            run.ever_ignited, run.cumulative_hazard,
            run.preventive_wetlines, run.reactive_suppressions,
            run.request.vulnerability_layer,
        )
        return SimulationResponse(
            simulation_id=simulation_id, scenario_id=run.request.scenario_id,
            data_source=run.built.data_source, state=snap,
            dataset_provenance=run.built.dataset_provenance,
            dataset_digest=run.built.dataset_digest,
            planner_config=planner_config_id,
            applied_actions=run.applied_actions,
            agent_distance_m=run.agent_distance_m,
            vulnerability_layer=run.request.vulnerability_layer,
            safety_metrics=safety,
            fire_fronts=fronts,
            disruptions=run.disruptions,
            failed_agent_ids=sorted(run.engine.failed_agent_ids()),
            last_replanning_latency=run.last_replanning_latency,
            risk_map=risk.risk_map, risk_metadata=risk.metadata,
            rejected_actions=[
                ActionRejection(agent_id=item.agent_id, reason=item.reason)
                for item in run.engine.rejected_actions
            ],
        )

    @app.get("/playground", include_in_schema=False)
    def playground():
        return FileResponse(Path(__file__).with_name("playground.html"), media_type="text/html")

    @app.get("/", include_in_schema=False)
    def home():
        if dashboard.is_dir():
            return FileResponse(dashboard / "index.html", media_type="text/html")
        return playground()

    @app.get("/api/playground/presets/{preset}")
    def playground_preset(preset: str):
        if preset not in PRESET_IDS:
            raise HTTPException(status_code=404, detail="Synthetic preset not found")
        state = create_scenario(preset, [(32, 32)], seed=0, duration_steps=1).snapshot()
        fixture = synthetic_processed_fixture()
        dataset = ProcessedDataset(
            provenance=DatasetProvenance(
                category="synthetic", dataset_id=f"playground-{preset}", version="1",
                description="Synthetic engineering playground preset",
            ),
            units=fixture.units,
            environment=state.environment,
        )
        payload = {
            "processed_dataset": dataset.model_dump(mode="json"),
            "agents": [agent.model_dump(mode="json") for agent in state.agents],
            "refill_depots": [depot.model_dump(mode="json") for depot in state.refill_depots],
        }
        if preset in ("synthetic_settlement", "wind_shift_challenge"):
            payload["agents"] = [
                {"agent_id": i + 1, "position": list(pos), "resource_remaining": 4.0,
                 "resource_capacity": 4.0, "cooldown_steps_remaining": 0, "available": True}
                for i, pos in enumerate([(31, 32), (34, 35), (32, 34)] if preset == "synthetic_settlement" else [(31, 32), (34, 35), (32, 34), (36, 31)])
            ]
            payload["refill_depots"] = [{"position": [30, 32], "remaining_stock": 8.0}]
            payload["vulnerability_layer"] = synthetic_settlement_layer().model_dump(mode="json")
            payload["weather_changes"] = [
                {
                    "step": 5,
                    "weather": Weather(
                        temperature_c=35, humidity_pct=20, wind_speed_mps=7.5, wind_direction_deg=90,
                    ).model_dump(mode="json"),
                }
            ] if preset == "synthetic_settlement" else []
        return payload

    @app.post("/api/simulations", response_model=SimulationResponse, status_code=201)
    def create_simulation(request: CreateSimulationRequest):
        run = build_run(request)
        simulation_id = str(uuid4())
        with runs_lock:
            runs[simulation_id] = run
        return response(simulation_id, run)

    @app.get("/api/simulations/{simulation_id}", response_model=SimulationResponse)
    def get_simulation(simulation_id: str):
        run = get_run(simulation_id)
        with run.lock:
            return response(simulation_id, run)

    @app.post("/api/simulations/{simulation_id}/step", response_model=SimulationResponse)
    def step_simulation(simulation_id: str, request: StepRequest):
        run = get_run(simulation_id)
        with run.lock:
            with runs_lock:
                if runs.get(simulation_id) is not run:
                    raise HTTPException(status_code=409, detail="Simulation was reset")
            state = run.engine.snapshot()
            if state.step != request.expected_step:
                raise HTTPException(status_code=409, detail="Simulation step is stale")
            if state.metrics.status != RunStatus.RUNNING:
                raise HTTPException(status_code=409, detail="Simulation is terminal")
            if request.actions is None:
                if run.planner is None:
                    raise HTTPException(status_code=503, detail="No autonomous planner configured")
                try:
                    planned = advance_with_planner(
                        run.engine, run.planner, run.request.strategy, run.predictor,
                        risk_result=risk_for_run(run),
                    )
                    actions = planned.recommendations
                except PlanningError as exc:
                    raise HTTPException(status_code=503, detail=str(exc)) from exc
            else:
                run.engine.step(request.actions)
                actions = [
                    action.model_copy(update={"route": [], "assigned_target": None})
                    for action in request.actions
                ]
            before_cells = state.cell_states
            rejected_ids = {item.agent_id for item in run.engine.rejected_actions}
            run.applied_actions = [action for action in actions if action.agent_id not in rejected_ids]
            for action in run.applied_actions:
                if action.action_type == ActionType.MOVE:
                    run.agent_distance_m[action.agent_id] = run.agent_distance_m.get(action.agent_id, 0) + CELL_METRES
                elif action.action_type == ActionType.SUPPRESS:
                    tr, tc = action.target
                    if before_cells[tr][tc] == CellState.UNBURNED:
                        run.preventive_wetlines += 1
                    elif before_cells[tr][tc] == CellState.BURNING:
                        run.reactive_suppressions += 1
            after_state = run.engine.snapshot()
            run.ever_ignited |= _ignited_coords(after_state)
            run.cumulative_hazard += compute_step_hazard(after_state)
            return response(simulation_id, run)

    @app.post("/api/simulations/{simulation_id}/reset", response_model=SimulationResponse)
    def reset_simulation(simulation_id: str):
        run = get_run(simulation_id)
        with run.lock:
            replacement = build_run(run.request)
            new_id = str(uuid4())
            with runs_lock:
                if runs.get(simulation_id) is not run:
                    raise HTTPException(status_code=409, detail="Simulation was reset")
                del runs[simulation_id]
                runs[new_id] = replacement
            return response(new_id, replacement)

    @app.post("/api/simulations/{simulation_id}/weather", response_model=SimulationResponse)
    def update_weather(simulation_id: str, request: WeatherUpdateRequest):
        run = get_run(simulation_id)
        with run.lock:
            with runs_lock:
                if runs.get(simulation_id) is not run:
                    raise HTTPException(status_code=409, detail="Simulation was reset")
            if run.engine.snapshot().step != request.expected_step:
                raise HTTPException(status_code=409, detail="Simulation step is stale")
            if run.engine.status != RunStatus.RUNNING:
                raise HTTPException(status_code=409, detail="Simulation is terminal")
            run.engine.set_weather(request.weather)
            run.risk = None
            run.risk_step = None
            return response(simulation_id, run)

    @app.post("/api/simulations/{simulation_id}/disrupt", response_model=SimulationResponse)
    def disrupt_simulation(simulation_id: str, request: DisruptRequest):
        run = get_run(simulation_id)
        with run.lock:
            with runs_lock:
                if runs.get(simulation_id) is not run:
                    raise HTTPException(status_code=409, detail="Simulation was reset")
            if run.engine.snapshot().step != request.expected_step:
                raise HTTPException(status_code=409, detail="Simulation step is stale")
            if run.engine.status != RunStatus.RUNNING:
                raise HTTPException(status_code=409, detail="Simulation is terminal")
            prev_targets = {a.agent_id: a.assigned_target for a in run.applied_actions}
            try:
                record, risk_result, fronts, planned_actions = apply_disruption_and_replan(
                    run.engine,
                    request.event,
                    run.applied_event_ids,
                    planner=run.planner,
                    strategy=run.request.strategy,
                    predictor=run.predictor,
                    vulnerability_layer=run.request.vulnerability_layer,
                    prev_fronts=run.fire_fronts or None,
                    previous_targets=prev_targets,
                )
            except DuplicateDisruptionError as exc:
                raise HTTPException(status_code=409, detail=str(exc)) from exc
            except ValueError as exc:
                raise HTTPException(status_code=422, detail=str(exc)) from exc
            except RuntimeError as exc:
                raise HTTPException(status_code=409, detail=str(exc)) from exc
            run.risk = risk_result
            run.risk_step = run.engine.snapshot().step
            run.fire_fronts = fronts
            run.disruptions.append(record)
            run.last_replanning_latency = record.latency
            if planned_actions:
                run.applied_actions = planned_actions
            run.ever_ignited |= _ignited_coords(run.engine.snapshot())
            return response(simulation_id, run)

    @app.post("/api/wind-shift/compare", response_model=WindShiftForkResponse)
    def wind_shift_compare(request: WindShiftCompareRequest):
        try:
            predictor = (
                predictor_factory(request.scenario.model_copy(deep=True), request.seed, Strategy.BASELINE)
                if predictor_factory else None
            )
            return run_wind_shift_comparison(
                request.scenario, request.seed, request.event, request.disruption_step, predictor=predictor,
            )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc

    @app.get("/api/simulations/{simulation_id}/metrics", response_model=MetricsResponse)
    def get_metrics(simulation_id: str):
        run = get_run(simulation_id)
        with run.lock:
            state = run.engine.snapshot()
            return MetricsResponse(simulation_id=simulation_id, step=state.step, metrics=state.metrics)

    @app.get("/api/simulations/{simulation_id}/risk-comparison")
    def risk_comparison(simulation_id: str, expected_step: int):
        from engine.synthetic_model import SyntheticForest

        run = get_run(simulation_id)
        with run.lock:
            state = run.engine.snapshot()
            if state.step != expected_step:
                raise HTTPException(status_code=409, detail="Simulation step is stale")
            if state.metrics.status != RunStatus.RUNNING:
                raise HTTPException(status_code=409, detail="Compare risk on an active snapshot")
            try:
                forest = predict_risk(run.engine, SyntheticForest())
            except (OSError, ValueError) as exc:
                raise HTTPException(status_code=503, detail="Synthetic model unavailable") from exc
            if forest.metadata.source != "trained":
                raise HTTPException(status_code=503, detail="Synthetic model inference failed")
            heuristic = predict_risk(run.engine)
            return {
                "heuristic": {"scores": heuristic.risk_map, "definition": heuristic.metadata.meaning},
                "synthetic": {"scores": forest.risk_map, "definition": forest.metadata.meaning},
            }

    @app.get("/api/ai-metadata")
    def ai_metadata():
        """Actual runtime AI, model-validation, and preprocessing status (read-only)."""
        import json as _json
        root = Path(__file__).resolve().parent.parent
        report_path = root / "models" / "synthetic_model_report.json"
        prep_path = root / "docs" / "preprocessing_report_synthetic.json"
        model_report = _json.loads(report_path.read_text(encoding="utf-8")) if report_path.is_file() else None
        prep_report = _json.loads(prep_path.read_text(encoding="utf-8")) if prep_path.is_file() else None
        mode = "trained" if predictor_factory is not None else "heuristic"
        return {
            "prediction_mode": mode,
            "predictor_config": predictor_config_id or ("configured predictor" if predictor_factory else "engine heuristic (untrained fallback)"),
            "planner_config": planner_config_id,
            "dataset_type": "synthetic",
            "organiser_dataset_available": False,
            "model_report": model_report,
            "preprocessing_report": prep_report,
        }

    @app.get("/api/simulations/{simulation_id}/susceptibility/{row}/{column}")
    def susceptibility(simulation_id: str, row: int, column: int):
        from integrations.team_risk import explain
        if not (0 <= row < 64 and 0 <= column < 64):
            raise HTTPException(status_code=422, detail="Coordinates must be within 0..63")
        run = get_run(simulation_id)
        with run.lock:
            state = run.engine.snapshot()
            return dict(source="team heuristic", meaning="Relative susceptibility, not ignition probability",
                        step=state.step, explanation=explain(state.environment.model_dump(), state.model_dump(), row, column))

    @app.post("/api/compare", response_model=CompareResponse)
    def compare_simulations(request: CompareRequest):
        if planner_factory is None:
            raise HTTPException(status_code=503, detail="No autonomous planner configured")
        try:
            return compare(
                request, planner_factory, predictor_factory,
                predictor_config_id=predictor_config_id, planner_config_id=planner_config_id,
            )
        except PlanningError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    @app.post("/api/forecast", response_model=ForecastResponse)
    def forecast_simulations(request: ForecastRequest):
        try:
            result = forecast(request.scenario, request.seeds)
            return ForecastResponse.model_validate(result, from_attributes=True)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    return app


app = create_app()
