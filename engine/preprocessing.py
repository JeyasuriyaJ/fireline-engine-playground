"""Offline adapter for aligned cell and timestamped weather CSV exports."""
import csv
from datetime import datetime, timedelta, timezone
from pathlib import Path

from engine.datasets import DatasetProvenance, DatasetUnits, ProcessedDataset
from shared.contracts import GRID_SIZE, STEP_MINUTES, Weather

CELL_FIELDS = ("elevation_m", "slope_deg", "vegetation_density", "fuel_moisture", "burnable_mask")


def read_rows(path: Path, fields: tuple[str, ...]):
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        if sorted(reader.fieldnames or []) != sorted(fields):
            raise ValueError(f"{path}: expected columns {', '.join(fields)}")
        for row in reader:
            if set(row) != set(fields) or any(value is None or not value.strip() for value in row.values()):
                raise ValueError(f"{path}:{reader.line_num}: incomplete record")
            yield reader.line_num, {key: value.strip() for key, value in row.items()}


def insert_unique(records, key, value, location):
    if key in records and records[key] != value:
        raise ValueError(f"{location}: conflicting duplicate for {key}")
    records[key] = value


def preprocess(cells_path: Path, weather_path: Path, provenance: DatasetProvenance,
               units: DatasetUnits) -> dict:
    """Build ScenarioRequest fields from a complete grid and contiguous weather.

    Coordinates must already refer to the same north-up 100 m grid. Weather
    timestamps require an explicit offset. The first timestamp is step zero.
    """
    cells = {}
    for line, row in read_rows(cells_path, ("row", "column", *CELL_FIELDS)):
        location = f"{cells_path}:{line}"
        r, c = int(row["row"]), int(row["column"])
        if not (0 <= r < GRID_SIZE and 0 <= c < GRID_SIZE):
            raise ValueError(f"{location}: cell outside grid")
        mask = row["burnable_mask"].lower()
        if mask not in {"true", "false"}:
            raise ValueError(f"{location}: burnable_mask must be true or false")
        values = tuple(float(row[field]) for field in CELL_FIELDS[:-1]) + (mask == "true",)
        insert_unique(cells, (r, c), values, location)
    if len(cells) != GRID_SIZE ** 2:
        raise ValueError(f"Incomplete cell grid: {len(cells)} of {GRID_SIZE ** 2} cells")

    weather = {}
    for line, row in read_rows(weather_path, ("timestamp", *Weather.model_fields)):
        stamp = datetime.fromisoformat(row.pop("timestamp"))
        if stamp.utcoffset() is None:
            raise ValueError(f"{weather_path}:{line}: timestamp needs a UTC offset")
        insert_unique(weather, stamp.astimezone(timezone.utc), Weather.model_validate(row),
                      f"{weather_path}:{line}")
    if not weather:
        raise ValueError("Weather file has no observations")
    ordered = sorted(weather)
    start = ordered[0]
    for step, stamp in enumerate(ordered):
        if stamp != start + timedelta(minutes=STEP_MINUTES * step):
            raise ValueError(f"Weather must be contiguous at {STEP_MINUTES}-minute intervals")

    environment = {field: [[cells[r, c][i] for c in range(GRID_SIZE)]
                           for r in range(GRID_SIZE)] for i, field in enumerate(CELL_FIELDS)}
    environment.update(weather[start].model_dump())
    dataset = ProcessedDataset(provenance=provenance, units=units, environment=environment)
    changes = [
        {"step": step, "weather": weather[stamp].model_dump(mode="json")}
        for step, stamp in enumerate(ordered[1:], 1) if weather[stamp] != weather[ordered[step - 1]]
    ]
    return {"processed_dataset": dataset.model_dump(mode="json"),
            "weather_changes": changes, "duration_steps": len(ordered)}
