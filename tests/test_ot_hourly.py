import json

import numpy as np
import pytest

from scripts.benchmark_ot_hourly import STATIC, load_fire


def test_hourly_labels_score_only_new_pixels_in_frontier(tmp_path):
    before = np.zeros((24, 24), dtype=np.uint8)
    before[1, 1] = 1
    after = before.copy()
    after[1, 2] = after[23, 23] = 1
    meta = {
        "uid": "synthetic-test",
        "t0_utc": "2025-01-01T14:05:00Z",
        "t1_utc": "2025-01-01T15:05:00Z",
        "tile": {"grid_size": 24, "crs_utm": "EPSG:32612", "transform": [100, 0, 0, 0, -100, 0]},
        "static": {"continuous_channels": list(STATIC)},
    }
    def save():
        np.savez(tmp_path / "fixture.npz", x_mask=before, y_mask=after,
                 static_cont=np.ones((len(STATIC), 24, 24)), meta_json=json.dumps(meta))

    entry = {"sample": "fixture", "uid": "synthetic-test"}
    save()
    features, labels, actual = load_fire(tmp_path, entry)
    assert actual["new_total"] == 2 and actual["new_scored"] == 1
    assert labels.sum() == 1
    assert features[labels, 0] == pytest.approx([0.1])
    meta["t1_utc"] = "2025-01-01T15:06:00Z"
    save()
    with pytest.raises(ValueError, match="exact 60-minute"):
        load_fire(tmp_path, entry)
