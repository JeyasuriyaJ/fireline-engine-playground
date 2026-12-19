"""Reusable raw CSV preprocessing, unit standardisation, resampling, and auditing.

Preserves `engine.preprocessing.preprocess` for strict aligned-CSV imports while
handling messy raw tabular exports explicitly and honestly. Every imputation,
deduplication, conversion, and resampling step is logged into a structured JSON
report — coarse historical inputs are never silently represented as accurate
100 m / 10 min ground-truth observations.
"""
from collections import defaultdict
import csv
from datetime import datetime, timedelta, timezone
import hashlib
import json
import math
from pathlib import Path
from typing import Any, Literal

import numpy as np
from pydantic import BaseModel, Field

from engine.datasets import DatasetProvenance, DatasetUnits, ProcessedDataset
from shared.contracts import GRID_SIZE, STEP_MINUTES, Weather

MissingPolicy = Literal["reject", "median", "forward_fill"]
DuplicatePolicy = Literal["reject", "mean", "last"]
ResampleMethod = Literal["nearest", "bilinear"]

CANONICAL_UNITS = DatasetUnits(
    elevation_m="m",
    slope_deg="degree",
    vegetation_density="fraction",
    fuel_moisture="fraction",
    temperature_c="degC",
    humidity_pct="percent",
    wind_speed_mps="m/s",
    wind_direction_deg="degree_from_north_meteorological",
)

CELL_COLS = ("row", "column", "elevation_m", "slope_deg", "vegetation_density", "fuel_moisture", "burnable_mask")
NUMERIC_CELL_COLS = ("elevation_m", "slope_deg", "vegetation_density", "fuel_moisture")
WEATHER_COLS = ("timestamp", "temperature_c", "humidity_pct", "wind_speed_mps", "wind_direction_deg")
NUMERIC_WEATHER_COLS = ("temperature_c", "humidity_pct", "wind_speed_mps", "wind_direction_deg")


class RawPreprocessingOptions(BaseModel):
    source_rows: int = Field(default=GRID_SIZE, gt=0)
    source_cols: int = Field(default=GRID_SIZE, gt=0)
    missing_policy: MissingPolicy = "median"
    duplicate_policy: DuplicatePolicy = "mean"
    wrap_wind_direction: bool = True
    spatial_resample: ResampleMethod = "bilinear"
    temporal_fill_gaps: bool = True
    max_temporal_gap_minutes: int = Field(default=120, ge=STEP_MINUTES)
    # Explicit declared input units (never guessed from magnitudes!).
    temperature_unit: Literal["degC", "degF", "K"] = "degC"
    wind_speed_unit: Literal["m/s", "km/h", "mph"] = "m/s"
    elevation_unit: Literal["m", "ft"] = "m"
    fraction_unit: Literal["fraction", "percent"] = "fraction"


class PreprocessingReport(BaseModel):
    category: Literal["synthetic", "historical", "organiser"]
    dataset_id: str
    original_records: dict[str, int]
    missing_values: dict[str, int]
    duplicates_removed: dict[str, int]
    conflicting_duplicates: dict[str, int]
    invalid_records: int
    rejected_records: int
    corrected_values: int
    unit_conversions: list[str]
    resampling_notes: list[str]
    engineered_features_summary: dict[str, float]
    final_processed_records: dict[str, int]
    dataset_digest: str
    warnings: list[str] = Field(default_factory=list)


def _convert_temp(v: float, unit: str) -> float:
    if unit == "degF":
        return (v - 32.0) * 5.0 / 9.0
    if unit == "K":
        return v - 273.15
    return v


def _convert_wind(v: float, unit: str) -> float:
    if unit == "km/h":
        return v / 3.6
    if unit == "mph":
        return v * 0.44704
    return v


def _convert_elev(v: float, unit: str) -> float:
    return v * 0.3048 if unit == "ft" else v


def _convert_fraction(v: float, unit: str) -> float:
    return v / 100.0 if unit == "percent" else v


def _parse_float(raw: str | None) -> float | None:
    if raw is None:
        return None
    s = raw.strip()
    if s == "" or s.lower() in {"nan", "null", "none", "na", "n/a", "-9999"}:
        return None
    val = float(s)
    return val if math.isfinite(val) else None


def _parse_bool(raw: str | None) -> bool | None:
    if raw is None:
        return None
    s = raw.strip().lower()
    if s in {"true", "1", "yes", "y"}:
        return True
    if s in {"false", "0", "no", "n"}:
        return False
    return None


def _resample_grid(arr: np.ndarray, target: int, method: ResampleMethod) -> np.ndarray:
    sh, sw = arr.shape
    if (sh, sw) == (target, target):
        return arr.copy()
    if method == "nearest":
        ri = np.clip(np.round(np.linspace(0, sh - 1, target)).astype(int), 0, sh - 1)
        ci = np.clip(np.round(np.linspace(0, sw - 1, target)).astype(int), 0, sw - 1)
        return arr[np.ix_(ri, ci)]
    # Bilinear interpolation (keeps continuous values bounded in source min..max).
    rf = np.linspace(0, sh - 1, target)
    cf = np.linspace(0, sw - 1, target)
    r0 = np.floor(rf).astype(int)
    c0 = np.floor(cf).astype(int)
    r1 = np.minimum(r0 + 1, sh - 1)
    c1 = np.minimum(c0 + 1, sw - 1)
    wr = (rf - r0)[:, None]
    wc = (cf - c0)[None, :]
    top = arr[r0][:, c0] * (1 - wc) + arr[r0][:, c1] * wc
    bot = arr[r1][:, c0] * (1 - wc) + arr[r1][:, c1] * wc
    return top * (1 - wr) + bot * wr


def preprocess_raw(
    cells_path: Path,
    weather_path: Path,
    provenance: DatasetProvenance,
    options: RawPreprocessingOptions | None = None,
) -> tuple[dict[str, Any], PreprocessingReport]:
    opts = options or RawPreprocessingOptions()
    unit_conversions: list[str] = []
    resampling_notes: list[str] = []
    warnings: list[str] = []
    if opts.temperature_unit != "degC":
        unit_conversions.append(f"temperature: {opts.temperature_unit} -> degC")
    if opts.wind_speed_unit != "m/s":
        unit_conversions.append(f"wind_speed: {opts.wind_speed_unit} -> m/s")
    if opts.elevation_unit != "m":
        unit_conversions.append(f"elevation: {opts.elevation_unit} -> m")
    if opts.fraction_unit != "fraction":
        unit_conversions.append(f"vegetation_density/fuel_moisture: {opts.fraction_unit} -> fraction")

    missing_counts: dict[str, int] = defaultdict(int)
    dup_removed = {"cells": 0, "weather": 0}
    conflicting_dups = {"cells": 0, "weather": 0}
    invalid_records = 0
    rejected_records = 0
    corrected_values = 0

    # --- 1. Load, convert units, validate & deduplicate cell records ---
    raw_cell_count = 0
    cell_buckets: dict[tuple[int, int], list[dict[str, Any]]] = defaultdict(list)
    with cells_path.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames or not set(CELL_COLS).issubset(set(reader.fieldnames)):
            raise ValueError(f"{cells_path}: missing required columns {CELL_COLS}")
        for row in reader:
            raw_cell_count += 1
            try:
                r = int(float(row["row"].strip()))
                c = int(float(row["column"].strip()))
            except Exception:
                invalid_records += 1
                rejected_records += 1
                continue
            if not (0 <= r < opts.source_rows and 0 <= c < opts.source_cols):
                invalid_records += 1
                rejected_records += 1
                continue
            parsed: dict[str, Any] = {}
            for col in NUMERIC_CELL_COLS:
                try:
                    val = _parse_float(row.get(col))
                except ValueError:
                    val = None
                    invalid_records += 1
                if val is None:
                    missing_counts[col] += 1
                else:
                    if col == "elevation_m":
                        val = _convert_elev(val, opts.elevation_unit)
                    elif col in ("vegetation_density", "fuel_moisture"):
                        val = _convert_fraction(val, opts.fraction_unit)
                    # Range checks.
                    if col == "slope_deg" and not (0.0 <= val <= 90.0):
                        invalid_records += 1
                        val = None
                    elif col in ("vegetation_density", "fuel_moisture") and not (0.0 <= val <= 1.0):
                        invalid_records += 1
                        val = None
                parsed[col] = val
            bmask = _parse_bool(row.get("burnable_mask"))
            if bmask is None:
                missing_counts["burnable_mask"] += 1
            parsed["burnable_mask"] = bmask
            cell_buckets[(r, c)].append(parsed)

    resolved_cells: dict[tuple[int, int], dict[str, Any]] = {}
    for key, recs in cell_buckets.items():
        if len(recs) == 1:
            resolved_cells[key] = recs[0]
            continue
        unique = [json.dumps(x, sort_keys=True) for x in recs]
        if len(set(unique)) == 1:
            dup_removed["cells"] += len(recs) - 1
            resolved_cells[key] = recs[0]
        else:
            conflicting_dups["cells"] += 1
            if opts.duplicate_policy == "reject":
                raise ValueError(f"Conflicting duplicate cell record at {key}")
            dup_removed["cells"] += len(recs) - 1
            corrected_values += 1
            if opts.duplicate_policy == "last":
                resolved_cells[key] = recs[-1]
            else:
                merged: dict[str, Any] = {}
                for col in NUMERIC_CELL_COLS:
                    vals = [x[col] for x in recs if x[col] is not None]
                    merged[col] = float(np.mean(vals)) if vals else None
                bvals = [x["burnable_mask"] for x in recs if x["burnable_mask"] is not None]
                merged["burnable_mask"] = bool(bvals[-1]) if bvals else None
                resolved_cells[key] = merged

    # Check missing values policy on cells & compute column medians.
    medians: dict[str, float] = {}
    for col in NUMERIC_CELL_COLS:
        present = [x[col] for x in resolved_cells.values() if x[col] is not None]
        medians[col] = float(np.median(present)) if present else 0.0
    if missing_counts and opts.missing_policy == "reject":
        raise ValueError(f"Missing or invalid values rejected: {dict(missing_counts)}")

    grids: dict[str, np.ndarray] = {col: np.zeros((opts.source_rows, opts.source_cols), dtype=float) for col in NUMERIC_CELL_COLS}
    mask_grid = np.ones((opts.source_rows, opts.source_cols), dtype=bool)
    for r in range(opts.source_rows):
        for c in range(opts.source_cols):
            rec = resolved_cells.get((r, c))
            if rec is None:
                if opts.missing_policy == "reject":
                    raise ValueError(f"Missing cell record at ({r}, {c})")
                missing_counts["cell_record"] += 1
                for col in NUMERIC_CELL_COLS:
                    grids[col][r, c] = medians[col]
                    corrected_values += 1
                mask_grid[r, c] = True
                continue
            for col in NUMERIC_CELL_COLS:
                v = rec[col]
                if v is None:
                    v = medians[col]
                    corrected_values += 1
                grids[col][r, c] = v
            if rec["burnable_mask"] is None:
                mask_grid[r, c] = True
                corrected_values += 1
            else:
                mask_grid[r, c] = bool(rec["burnable_mask"])

    if (opts.source_rows, opts.source_cols) != (GRID_SIZE, GRID_SIZE):
        resampling_notes.append(
            f"Spatial grid resampled {opts.source_rows}x{opts.source_cols} -> {GRID_SIZE}x{GRID_SIZE} "
            f"(continuous={opts.spatial_resample}, mask=nearest). Coarse sources do NOT create true 100 m detail."
        )
        for col in NUMERIC_CELL_COLS:
            grids[col] = _resample_grid(grids[col], GRID_SIZE, opts.spatial_resample)
        mask_grid = _resample_grid(mask_grid.astype(float), GRID_SIZE, "nearest") >= 0.5
    else:
        resampling_notes.append("Spatial grid already 64x64; no spatial resampling applied.")

    # Clip continuous ranges cleanly after interpolation.
    grids["slope_deg"] = np.clip(grids["slope_deg"], 0.0, 90.0)
    grids["vegetation_density"] = np.clip(grids["vegetation_density"], 0.0, 1.0)
    grids["fuel_moisture"] = np.clip(grids["fuel_moisture"], 0.0, 1.0)

    # --- 2. Load, convert units, validate & align weather time series ---
    raw_weather_count = 0
    weather_buckets: dict[datetime, list[dict[str, float | None]]] = defaultdict(list)
    with weather_path.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames or not set(WEATHER_COLS).issubset(set(reader.fieldnames)):
            raise ValueError(f"{weather_path}: missing required columns {WEATHER_COLS}")
        for row in reader:
            raw_weather_count += 1
            ts_raw = (row.get("timestamp") or "").strip()
            try:
                stamp = datetime.fromisoformat(ts_raw)
                if stamp.utcoffset() is None:
                    raise ValueError("missing UTC offset")
                stamp = stamp.astimezone(timezone.utc)
            except Exception:
                invalid_records += 1
                rejected_records += 1
                continue
            parsed_w: dict[str, float | None] = {}
            for col in NUMERIC_WEATHER_COLS:
                try:
                    val = _parse_float(row.get(col))
                except ValueError:
                    val = None
                    invalid_records += 1
                if val is None:
                    missing_counts[col] += 1
                else:
                    if col == "temperature_c":
                        val = _convert_temp(val, opts.temperature_unit)
                    elif col == "wind_speed_mps":
                        val = _convert_wind(val, opts.wind_speed_unit)
                        if val < 0:
                            invalid_records += 1
                            val = None
                    elif col == "humidity_pct" and not (0.0 <= val <= 100.0):
                        invalid_records += 1
                        val = None
                    elif col == "wind_direction_deg":
                        if not (0.0 <= val < 360.0):
                            if opts.wrap_wind_direction:
                                val = val % 360.0
                                corrected_values += 1
                            else:
                                invalid_records += 1
                                val = None
                parsed_w[col] = val
            weather_buckets[stamp].append(parsed_w)

    if not weather_buckets:
        raise ValueError("No valid weather observations remain after validation")

    resolved_weather: dict[datetime, dict[str, float | None]] = {}
    for stamp, recs in sorted(weather_buckets.items()):
        if len(recs) == 1:
            resolved_weather[stamp] = recs[0]
            continue
        unique = [json.dumps(x, sort_keys=True) for x in recs]
        if len(set(unique)) == 1:
            dup_removed["weather"] += len(recs) - 1
            resolved_weather[stamp] = recs[0]
        else:
            conflicting_dups["weather"] += 1
            if opts.duplicate_policy == "reject":
                raise ValueError(f"Conflicting duplicate weather observation at {stamp.isoformat()}")
            dup_removed["weather"] += len(recs) - 1
            corrected_values += 1
            if opts.duplicate_policy == "last":
                resolved_weather[stamp] = recs[-1]
            else:
                resolved_weather[stamp] = {
                    col: (float(np.mean([x[col] for x in recs if x[col] is not None]))
                          if any(x[col] is not None for x in recs) else None)
                    for col in NUMERIC_WEATHER_COLS
                }

    # Fill missing weather fields using column median (or reject).
    w_medians = {
        col: float(np.median([x[col] for x in resolved_weather.values() if x[col] is not None]))
        if any(x[col] is not None for x in resolved_weather.values()) else 0.0
        for col in NUMERIC_WEATHER_COLS
    }
    ordered_stamps = sorted(resolved_weather)
    for idx, stamp in enumerate(ordered_stamps):
        rec = resolved_weather[stamp]
        for col in NUMERIC_WEATHER_COLS:
            if rec[col] is None:
                if opts.missing_policy == "reject":
                    raise ValueError(f"Missing weather value for {col} at {stamp.isoformat()}")
                if opts.missing_policy == "forward_fill" and idx > 0:
                    rec[col] = resolved_weather[ordered_stamps[idx - 1]][col]
                else:
                    rec[col] = w_medians[col]
                corrected_values += 1

    # Temporal alignment onto contiguous 10-minute steps.
    start, end = ordered_stamps[0], ordered_stamps[-1]
    step_delta = timedelta(minutes=STEP_MINUTES)
    aligned_weather: list[Weather] = []
    interpolated_steps = 0
    cursor = start
    idx = 0
    while cursor <= end:
        if cursor in resolved_weather:
            aligned_weather.append(Weather.model_validate(resolved_weather[cursor]))
        else:
            if not opts.temporal_fill_gaps:
                raise ValueError(f"Missing 10-minute weather step at {cursor.isoformat()}")
            while idx + 1 < len(ordered_stamps) and ordered_stamps[idx + 1] < cursor:
                idx += 1
            prev_t = ordered_stamps[idx]
            next_t = ordered_stamps[min(idx + 1, len(ordered_stamps) - 1)]
            gap_min = (next_t - prev_t).total_seconds() / 60.0
            if gap_min > opts.max_temporal_gap_minutes:
                raise ValueError(f"Temporal gap of {gap_min:.0f} min exceeds max_temporal_gap_minutes={opts.max_temporal_gap_minutes}")
            frac = 0.0 if next_t == prev_t else (cursor - prev_t).total_seconds() / (next_t - prev_t).total_seconds()
            interp = {}
            for col in NUMERIC_WEATHER_COLS:
                p0 = float(resolved_weather[prev_t][col])  # type: ignore[arg-type]
                p1 = float(resolved_weather[next_t][col])  # type: ignore[arg-type]
                if col == "wind_direction_deg":
                    # Circular shortest-arc interpolation mod 360.
                    diff = ((p1 - p0 + 540.0) % 360.0) - 180.0
                    interp[col] = (p0 + frac * diff) % 360.0
                else:
                    interp[col] = p0 + frac * (p1 - p0)
            aligned_weather.append(Weather.model_validate(interp))
            interpolated_steps += 1
            corrected_values += 1
        cursor += step_delta

    if interpolated_steps:
        resampling_notes.append(
            f"Temporal alignment linearly interpolated {interpolated_steps} missing 10-minute step(s) "
            f"(circular shortest-arc for wind direction). Interpolated steps are NOT observed measurements."
        )
    else:
        resampling_notes.append("Temporal series already contiguous at 10-minute intervals.")

    if provenance.category != "organiser":
        warnings.append(
            f"Provenance category is '{provenance.category}' — mandatory organiser datasets are still required."
        )

    # Engineered feature summary for auditing / Data & AI panel.
    dryness = 1.0 - grids["fuel_moisture"]
    gy, gx = np.gradient(grids["elevation_m"], 100.0)
    grad_mag = np.hypot(gx, gy)
    w0 = aligned_weather[0]
    w0_rad = math.radians((w0.wind_direction_deg + 180.0) % 360.0)
    engineered = {
        "mean_vegetation_density": round(float(np.mean(grids["vegetation_density"])), 4),
        "mean_fuel_moisture": round(float(np.mean(grids["fuel_moisture"])), 4),
        "mean_dryness_index": round(float(np.mean(dryness)), 4),
        "mean_elevation_grade": round(float(np.mean(grad_mag)), 4),
        "burnable_fraction": round(float(np.mean(mask_grid)), 4),
        "initial_downwind_u_mps": round(math.sin(w0_rad) * w0.wind_speed_mps, 3),
        "initial_downwind_v_mps": round(-math.cos(w0_rad) * w0.wind_speed_mps, 3),
    }

    environment: dict[str, Any] = {
        "elevation_m": grids["elevation_m"].tolist(),
        "slope_deg": grids["slope_deg"].tolist(),
        "vegetation_density": grids["vegetation_density"].tolist(),
        "fuel_moisture": grids["fuel_moisture"].tolist(),
        "burnable_mask": mask_grid.tolist(),
        **w0.model_dump(),
    }
    dataset = ProcessedDataset(provenance=provenance, units=CANONICAL_UNITS, environment=environment)
    canonical = json.dumps(dataset.model_dump(mode="json"), sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")
    digest = hashlib.sha256(canonical).hexdigest()

    weather_changes = [
        {"step": step, "weather": aligned_weather[step].model_dump(mode="json")}
        for step in range(1, len(aligned_weather))
        if aligned_weather[step] != aligned_weather[step - 1]
    ]
    payload = {
        "processed_dataset": dataset.model_dump(mode="json"),
        "weather_changes": weather_changes,
        "duration_steps": len(aligned_weather),
    }
    report = PreprocessingReport(
        category=provenance.category,
        dataset_id=provenance.dataset_id,
        original_records={"cells": raw_cell_count, "weather": raw_weather_count},
        missing_values=dict(missing_counts),
        duplicates_removed=dup_removed,
        conflicting_duplicates=conflicting_dups,
        invalid_records=invalid_records,
        rejected_records=rejected_records,
        corrected_values=corrected_values,
        unit_conversions=unit_conversions,
        resampling_notes=resampling_notes,
        engineered_features_summary=engineered,
        final_processed_records={"cells": GRID_SIZE * GRID_SIZE, "weather_steps": len(aligned_weather)},
        dataset_digest=digest,
        warnings=warnings,
    )
    return payload, report
