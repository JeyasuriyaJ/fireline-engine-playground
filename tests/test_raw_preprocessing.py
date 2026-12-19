"""Unit and invalid-data tests for raw preprocessing and quality reporting."""
import csv
from datetime import datetime, timedelta, timezone

import pytest

from engine.datasets import DatasetProvenance
from engine.raw_preprocessing import RawPreprocessingOptions, preprocess_raw


def _write_dirty_raw(tmp_path, *, rows=32, cols=32):
    cells = tmp_path / "raw_cells.csv"
    weather = tmp_path / "raw_weather.csv"
    with cells.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(("row", "column", "elevation_m", "slope_deg", "vegetation_density", "fuel_moisture", "burnable_mask"))
        for r in range(rows):
            for c in range(cols):
                elev = 3937.0 if not (r == 0 and c == 1) else ""  # feet -> ~1200 m, missing at (0,1)
                veg = 60.0 if not (r == 1 and c == 1) else 150.0  # percent, invalid 150% at (1,1)
                moist = 25.0
                w.writerow([r, c, elev, 5.0, veg, moist, "yes" if c != 15 else "no"])
        w.writerow([0, 0, 3937.0, 5.0, 60.0, 25.0, "yes"])  # exact duplicate
        w.writerow([2, 2, 4000.0, 5.0, 62.0, 20.0, "yes"])  # conflicting duplicate
        w.writerow([99, 99, 1000.0, 0.0, 50.0, 25.0, "yes"])  # out-of-bounds rejected row
    start = datetime(2026, 1, 1, 10, 0, tzinfo=timezone.utc)
    with weather.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(("timestamp", "temperature_c", "humidity_pct", "wind_speed_mps", "wind_direction_deg"))
        w.writerow([start.isoformat(), 86.0, 40.0, 14.4, 370.0])  # F, km/h, wrapped dir -> 30 C, 4 m/s, 10 deg
        w.writerow([(start + timedelta(minutes=20)).isoformat(), 89.6, 30.0, 21.6, 350.0])  # 20-min gap -> interp step 1
        w.writerow(["bad-timestamp", 80.0, 30.0, 10.0, 90.0])  # rejected
    return cells, weather


def test_raw_preprocessing_cleans_converts_resamples_and_reports(tmp_path):
    cells, weather = _write_dirty_raw(tmp_path, rows=32, cols=32)
    prov = DatasetProvenance(
        category="synthetic", dataset_id="dirty-raw-test", version="1",
        description="Synthetic raw dirty CSV fixture for pipeline testing",
    )
    opts = RawPreprocessingOptions(
        source_rows=32, source_cols=32,
        temperature_unit="degF", wind_speed_unit="km/h", elevation_unit="ft", fraction_unit="percent",
        missing_policy="median", duplicate_policy="mean", spatial_resample="bilinear",
    )
    payload, report = preprocess_raw(cells, weather, prov, opts)
    env = payload["processed_dataset"]["environment"]
    assert len(env["elevation_m"]) == 64 and len(env["elevation_m"][0]) == 64
    assert abs(env["temperature_c"] - 30.0) < 1e-6
    assert abs(env["wind_speed_mps"] - 4.0) < 1e-6
    assert abs(env["wind_direction_deg"] - 10.0) < 1e-6
    assert abs(env["elevation_m"][0][0] - 1200.0) < 2.0
    assert payload["duration_steps"] == 3
    # Circular shortest-arc midpoint between 10 deg and 350 deg is 0 deg (not 180 deg!).
    mid_dir = payload["weather_changes"][0]["weather"]["wind_direction_deg"]
    assert mid_dir < 1.0 or mid_dir > 359.0
    assert report.duplicates_removed["cells"] == 2  # 1 exact + 1 conflicting merged
    assert report.conflicting_duplicates["cells"] == 1
    assert report.rejected_records == 2
    assert report.invalid_records >= 2
    assert report.corrected_values >= 4
    assert any("resampled 32x32 -> 64x64" in n for n in report.resampling_notes)
    assert any("interpolated 1" in n for n in report.resampling_notes)
    assert report.final_processed_records == {"cells": 4096, "weather_steps": 3}
    assert len(report.dataset_digest) == 64


def test_raw_preprocessing_strict_reject_modes_and_gap_limit(tmp_path):
    cells, weather = _write_dirty_raw(tmp_path, rows=32, cols=32)
    prov = DatasetProvenance(
        category="synthetic", dataset_id="strict-reject-test", version="1",
        description="Synthetic strict rejection check",
    )
    with pytest.raises(ValueError, match="Conflicting duplicate"):
        preprocess_raw(cells, weather, prov, RawPreprocessingOptions(
            source_rows=32, source_cols=32, duplicate_policy="reject",
        ))
    with pytest.raises(ValueError, match="Missing or invalid"):
        preprocess_raw(cells, weather, prov, RawPreprocessingOptions(
            source_rows=32, source_cols=32, duplicate_policy="mean", missing_policy="reject",
        ))
    with pytest.raises(ValueError, match="exceeds max_temporal_gap_minutes"):
        preprocess_raw(cells, weather, prov, RawPreprocessingOptions(
            source_rows=32, source_cols=32,
            temperature_unit="degF", wind_speed_unit="km/h", elevation_unit="ft", fraction_unit="percent",
            max_temporal_gap_minutes=10,
        ))
