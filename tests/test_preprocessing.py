"""Synthetic tabular fixtures for the offline dataset pipeline."""
import csv
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from api.demo import app
from engine.datasets import synthetic_processed_fixture
from engine.preprocessing import CELL_FIELDS, preprocess


@pytest.fixture
def synthetic_sources(tmp_path):
    fixture = synthetic_processed_fixture()
    cells = tmp_path / "synthetic_cells.csv"
    weather = tmp_path / "synthetic_weather.csv"
    with cells.open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(("row", "column", *CELL_FIELDS))
        for row in range(64):
            for col in range(64):
                writer.writerow([row, col, 1200, 0, 0.6, 0.25, "true"])
        writer.writerow([0, 0, 1200, 0, 0.6, 0.25, "true"])
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    with weather.open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(("timestamp", "temperature_c", "humidity_pct", "wind_speed_mps", "wind_direction_deg"))
        for tick in (2, 0, 1):
            writer.writerow([(start + timedelta(minutes=10 * tick)).isoformat(), 32, 30, 4, 270 if tick == 0 else 90])
    return cells, weather, fixture.provenance, fixture.units


def test_preprocessed_synthetic_data_steps_and_compares(synthetic_sources):
    scenario = dict(preprocess(*synthetic_sources), scenario_id="synthetic-import",
                    ignition_points=[[32, 32]])
    assert len(scenario["weather_changes"]) == 1
    with TestClient(app) as client:
        created = client.post("/api/simulations", json=dict(scenario, seed=7, strategy="baseline"))
        assert created.status_code == 201
        data = created.json()
        assert data["dataset_provenance"]["category"] == "synthetic"
        url = f"/api/simulations/{data['simulation_id']}/step"
        assert client.post(url, json={"expected_step": 0}).status_code == 200
        stepped = client.post(url, json={"expected_step": 1})
        assert stepped.status_code == 200
        assert stepped.json()["state"]["environment"]["wind_direction_deg"] == 90
        compared = client.post("/api/compare", json={"scenarios": [scenario], "seeds": [7]})
        assert compared.status_code == 200
        assert compared.json()["pairs"][0]["dataset_digest"] == data["dataset_digest"]


@pytest.mark.parametrize("fault,expected", [
    ("duplicate", "conflicting duplicate"), ("blank", "incomplete record"),
    ("gap", "contiguous"), ("range", "less than or equal"),
])
def test_preprocessing_rejects_bad_records(synthetic_sources, fault, expected):
    cells, weather, *_ = synthetic_sources
    if fault == "duplicate":
        with cells.open("a") as stream:
            stream.write("0,0,1000,0,0.6,0.25,true\n")
    if fault == "blank":
        cells.write_text(cells.read_text().replace("0.6,0.25", "0.6,", 1))
    if fault == "gap":
        weather.write_text(weather.read_text().replace("00:10:00", "00:11:00"))
    if fault == "range":
        cells.write_text(cells.read_text().replace("0.6,0.25", "1.6,0.25"))
    with pytest.raises(ValueError, match=expected):
        preprocess(*synthetic_sources)
