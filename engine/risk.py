"""Prediction integration for detached simulation snapshots."""
from dataclasses import dataclass
import logging

import numpy as np

from engine.spread import SpreadEngine
from shared.contracts import GRID_SIZE, CellState, RiskMetadata, RiskPredictor, RunStatus

logger = logging.getLogger(__name__)

TRAINED_MEANING = (
    "Model-estimated probability that an eligible cell ignites in the next "
    "10-minute step, before new interventions."
)
FALLBACK_MEANING = (
    "Simulation-model conditional probability that an eligible cell ignites "
    "in the next 10-minute step, before new interventions; untrained fallback."
)


@dataclass(frozen=True)
class RiskResult:
    risk_map: list[list[float]]
    metadata: RiskMetadata
    fallback_reason: str | None = None


def _validate_map(output: object, eligible: np.ndarray) -> list[list[float]]:
    values = np.asarray(output)
    if values.shape != (GRID_SIZE, GRID_SIZE):
        raise ValueError("risk map must have shape (64, 64)")
    if values.dtype.kind not in "iuf":
        raise ValueError("risk map must contain real numbers")
    values = values.astype(float)
    if not np.isfinite(values).all() or np.any((values < 0) | (values > 1)):
        raise ValueError("risk map values must be finite and within 0-1")
    if np.any(values[~eligible] != 0):
        raise ValueError("risk map must be zero for ineligible cells")
    return values.tolist()


def predict_risk(engine: SpreadEngine, predictor: RiskPredictor | None = None) -> RiskResult:
    """Return a validated model prediction or the engine's labelled fallback.

    The injected predictor receives independent copies of both inputs. Exceptions and
    invalid outputs trigger fallback and are logged; no model failure mutates the run.
    """
    snapshot = engine.snapshot()
    eligible = (
        (np.asarray(snapshot.cell_states) == CellState.UNBURNED)
        & np.asarray(snapshot.environment.burnable_mask, dtype=bool)
        & (np.asarray(snapshot.remaining_fuel) > 0)
    )
    if snapshot.metrics.status != RunStatus.RUNNING:
        eligible[:] = False
    reason = None
    if predictor is not None and snapshot.metrics.status == RunStatus.RUNNING:
        try:
            output = predictor(snapshot.environment.model_copy(deep=True), snapshot.model_copy(deep=True))
            risk_map = _validate_map(output, eligible)
            return RiskResult(
                risk_map, RiskMetadata(source="trained", meaning=getattr(predictor, "risk_meaning", TRAINED_MEANING), horizon_steps=1)
            )
        except Exception as exc:
            reason = f"{type(exc).__name__}: {exc}"
            logger.warning("Risk predictor failed validation or inference: %s", reason)
    elif predictor is None:
        reason = "No trained predictor configured"
    else:
        reason = "Simulation is terminal"

    risk_map = _validate_map(engine.ignition_probabilities(), eligible)
    return RiskResult(
        risk_map, RiskMetadata(source="heuristic", meaning=FALLBACK_MEANING, horizon_steps=1), reason
    )
