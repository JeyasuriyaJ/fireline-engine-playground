from pydantic import Field, model_validator

from engine.datasets import DatasetProvenance, ProcessedDataset
from engine.disruption import DisruptionEvent, DisruptionRecord, ReplanningLatency
from engine.fire_fronts import FireFront
from engine.vulnerability import SafetyMetrics, VulnerabilityLayer
from shared.contracts import (
    Agent, AgentAction, Contract, Coordinate, Count, Metrics, RefillDepot, RiskMap,
    RiskMetadata, SimulationState, Strategy, Weather,
)


class WeatherChange(Contract):
    step: Count
    weather: Weather


class ScenarioRequest(Contract):
    scenario_id: str = Field(min_length=1)
    ignition_points: list[Coordinate] = Field(min_length=1)
    duration_steps: int = Field(gt=0)
    weather_changes: list[WeatherChange] = Field(default_factory=list)
    processed_dataset: ProcessedDataset | None = None
    agents: list[Agent] = Field(default_factory=list)
    refill_depots: list[RefillDepot] = Field(default_factory=list)
    vulnerability_layer: VulnerabilityLayer | None = None

    @model_validator(mode="after")
    def validate_schedule(self):
        steps = [change.step for change in self.weather_changes]
        if len(set(steps)) != len(steps) or any(step >= self.duration_steps for step in steps):
            raise ValueError("weather changes require unique step indices within the run")
        if len(set(self.ignition_points)) != len(self.ignition_points):
            raise ValueError("ignition points must be unique")
        if self.processed_dataset is None and (self.agents or self.refill_depots):
            raise ValueError("custom agents and refill depots require a processed dataset")
        return self


class CreateSimulationRequest(ScenarioRequest):
    seed: Count
    strategy: Strategy


class SandboxScenario(ScenarioRequest):
    ignition_points: list[Coordinate] = Field(default_factory=list, max_length=0)


class SandboxRunRequest(SandboxScenario):
    seed: Count
    strategy: Strategy = Strategy.OPTIMISED


class SandboxDeployment(Contract):
    crew_count: int = Field(ge=1, le=20, strict=True)
    crew_capacity: int = Field(ge=1, le=20, strict=True)
    depot_count: int = Field(ge=0, le=10, strict=True)
    depot_capacity: int = Field(ge=1, le=100, strict=True)
    crew_positions: list[Coordinate] | None = Field(default=None, max_length=20)
    depot_positions: list[Coordinate] | None = Field(default=None, max_length=10)
    seed: Count = 7
    duration_steps: int = Field(default=100, ge=1, le=500, strict=True)


class SandboxIgnition(Contract):
    expected_step: Count
    expected_ignitions: Count
    position: Coordinate


class StepRequest(Contract):
    expected_step: Count
    actions: list[AgentAction] | None = None
    expected_ignitions: Count | None = None


class FastForwardRequest(Contract):
    expected_step: Count
    steps: int = Field(default=10, gt=0, le=50)
    expected_ignitions: Count | None = None


class WeatherUpdateRequest(Contract):
    expected_step: Count
    weather: Weather


class DisruptRequest(Contract):
    expected_step: Count
    event: DisruptionEvent


class WindShiftCompareRequest(Contract):
    scenario: ScenarioRequest
    seed: Count
    disruption_step: Count
    event: DisruptionEvent


class ActionRejection(Contract):
    agent_id: Count
    reason: str


class SimulationResponse(Contract):
    simulation_id: str
    scenario_id: str
    data_source: str
    state: SimulationState
    risk_map: RiskMap
    risk_metadata: RiskMetadata
    rejected_actions: list[ActionRejection] = Field(default_factory=list)
    dataset_provenance: DatasetProvenance | None = None
    dataset_digest: str | None = None
    planner_config: str | None = None
    baseline_safety: SafetyMetrics | None = None
    optimised_safety: SafetyMetrics | None = None
    applied_actions: list[AgentAction] = Field(default_factory=list)
    agent_distance_m: dict[int, float] = Field(default_factory=dict)
    vulnerability_layer: VulnerabilityLayer | None = None
    safety_metrics: SafetyMetrics | None = None
    fire_fronts: list[FireFront] = Field(default_factory=list)
    disruptions: list[DisruptionRecord] = Field(default_factory=list)
    failed_agent_ids: list[int] = Field(default_factory=list)
    last_replanning_latency: ReplanningLatency | None = None
    termination_reason: str | None = None
    resource_status: str = "active"
    user_stopped: bool = False
    sandbox_ignitions: Count | None = None


class CompareRequest(Contract):
    scenarios: list[ScenarioRequest] = Field(min_length=1)
    seeds: list[Count] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_seeds(self):
        if len(set(self.seeds)) != len(self.seeds):
            raise ValueError("comparison seeds must be unique")
        if 2 * len(self.seeds) * sum(s.duration_steps for s in self.scenarios) > 160:
            raise ValueError("comparison exceeds 160 simulated run-steps")
        return self


class PairedResult(Contract):
    scenario_id: str
    data_source: str
    seed: Count
    baseline: Metrics
    optimised: Metrics
    burned_area_improvement_pct: float | None
    containment_time_improvement_pct: float | None
    resource_improvement_pct: float | None
    travel_improvement_pct: float | None
    scenario_index: Count = 0
    scenario_config: ScenarioRequest
    predictor_config: str
    dataset_provenance: DatasetProvenance | None = None
    dataset_digest: str | None = None
    planner_config: str | None = None
    baseline_safety: SafetyMetrics | None = None
    optimised_safety: SafetyMetrics | None = None


class CompareResponse(Contract):
    pairs: list[PairedResult]


class MetricsResponse(Contract):
    simulation_id: str
    step: Count
    metrics: Metrics


class ForecastRequest(Contract):
    scenario: ScenarioRequest
    seeds: list[Count] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_seeds(self):
        if len(set(self.seeds)) != len(self.seeds):
            raise ValueError("forecast seeds must be unique")
        if len(self.seeds) * self.scenario.duration_steps > 80:
            raise ValueError("forecast exceeds 80 simulated run-steps")
        return self


class ForecastResponse(Contract):
    scenario_id: str
    data_source: str
    seeds: list[Count]
    horizon_steps: int
    reach_probability: RiskMap
    standard_error: RiskMap
    burned_area_ha: list[Count]
    contained_runs: Count
    time_limited_runs: Count
    dataset_provenance: DatasetProvenance | None = None
    dataset_digest: str | None = None

