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
    ActionRejection, CompareRequest, CompareResponse, CreateSimulationRequest,
    ForecastRequest, ForecastResponse, MetricsResponse, ScenarioRequest, SimulationResponse, StepRequest,
    WeatherUpdateRequest,
)
from engine.datasets import DatasetProvenance, ProcessedDataset, synthetic_processed_fixture
from engine.benchmark import PlannerFactory, PredictorFactory, compare
from engine.forecast import forecast
from engine.planning import PlanningError, advance_with_planner
from engine.risk import RiskResult, predict_risk
from engine.scenario_loader import BuiltScenario, build_scenario
from engine.scenarios import PRESET_IDS, create_scenario
from engine.spread import SpreadEngine
from shared.contracts import ActionPlanner, RiskPredictor, RunStatus


@dataclass
class Run:
    request: CreateSimulationRequest
    built: BuiltScenario
    planner: ActionPlanner | None
    predictor: RiskPredictor | None
    lock: RLock = field(default_factory=RLock)
    risk_step: int | None = None
    risk: RiskResult | None = None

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
        return Run(request.model_copy(deep=True), built, planner, predictor)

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
        return SimulationResponse(
            simulation_id=simulation_id, scenario_id=run.request.scenario_id,
            data_source=run.built.data_source, state=run.engine.snapshot(),
            dataset_provenance=run.built.dataset_provenance,
            dataset_digest=run.built.dataset_digest,
            planner_config=planner_config_id,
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
        return {
            "processed_dataset": dataset.model_dump(mode="json"),
            "agents": [agent.model_dump(mode="json") for agent in state.agents],
            "refill_depots": [depot.model_dump(mode="json") for depot in state.refill_depots],
        }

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
                    advance_with_planner(
                        run.engine, run.planner, run.request.strategy, run.predictor,
                        risk_result=risk_for_run(run),
                    )
                except PlanningError as exc:
                    raise HTTPException(status_code=503, detail=str(exc)) from exc
            else:
                run.engine.step(request.actions)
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

    @app.get("/api/simulations/{simulation_id}/metrics", response_model=MetricsResponse)
    def get_metrics(simulation_id: str):
        run = get_run(simulation_id)
        with run.lock:
            state = run.engine.snapshot()
            return MetricsResponse(simulation_id=simulation_id, step=state.step, metrics=state.metrics)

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
