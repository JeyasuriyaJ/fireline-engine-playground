"""Convert CSV exports into a scenario fragment for the FIRELINE API.

Default mode uses strict aligned-CSV validation (`engine.preprocessing.preprocess`).
Use `--mode raw` for messy exports with explicit cleaning, unit conversion,
spatial/temporal resampling, and a JSON quality report.
"""
import argparse
import json
from pathlib import Path

from engine.datasets import DatasetProvenance, DatasetUnits
from engine.preprocessing import preprocess
from engine.raw_preprocessing import RawPreprocessingOptions, preprocess_raw


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("cells", "weather", "manifest", "output"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--mode", choices=("aligned", "raw"), default="aligned")
    parser.add_argument("--options", type=Path, default=None, help="JSON RawPreprocessingOptions file (raw mode)")
    parser.add_argument("--report", type=Path, default=None, help="Output path for PreprocessingReport JSON (raw mode)")
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    provenance = DatasetProvenance.model_validate(manifest["provenance"])
    if args.mode == "raw":
        opts = (
            RawPreprocessingOptions.model_validate(json.loads(args.options.read_text(encoding="utf-8")))
            if args.options else RawPreprocessingOptions()
        )
        result, report = preprocess_raw(args.cells, args.weather, provenance, opts)
        if args.report:
            args.report.write_text(report.model_dump_json(indent=2), encoding="utf-8")
    else:
        result = preprocess(args.cells, args.weather, provenance, DatasetUnits.model_validate(manifest["units"]))
    with args.output.open("x", encoding="utf-8") as output:
        json.dump(result, output, allow_nan=False)


if __name__ == "__main__":
    main()
