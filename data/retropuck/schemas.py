"""Export pydantic source models as JSON Schema, plus shared constants, for the TS types package.

Strict mode (RETROPUCK_STRICT, used by tests) only changes `extra`, which shows up as
`additionalProperties: false`. Those keys are removed so the output is the same either way.
"""

import json
from pathlib import Path
from typing import Any

from retropuck.importers.nst import DEFAULT_SITUATIONS
from retropuck.sources.nhl.models import MODEL_FOR
from retropuck.sources.nst.columns import TEAM_STAT_COLUMNS


def _strip_closed(node: Any) -> Any:
    if isinstance(node, dict):
        return {
            k: _strip_closed(v)
            for k, v in node.items()  # pyright: ignore[reportUnknownVariableType]
            if not (k == "additionalProperties" and v is False)
        }
    if isinstance(node, list):
        return [_strip_closed(v) for v in node]  # pyright: ignore[reportUnknownVariableType]
    return node


def _write(path: Path, data: object) -> Path:
    path.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n")
    return path


def export_schemas(out_dir: Path) -> list[Path]:
    """Write `<name>.schema.json` per model in MODEL_FOR and `constants.json` into out_dir."""
    out_dir.mkdir(parents=True, exist_ok=True)
    written = [
        _write(
            out_dir / f"{name}.schema.json",
            _strip_closed(model.model_json_schema(mode="serialization")),
        )
        for name, model in sorted(MODEL_FOR.items())
    ]
    constants = {
        "nstSituations": list(DEFAULT_SITUATIONS),
        "nstTeamStatColumns": list(TEAM_STAT_COLUMNS),
    }
    written.append(_write(out_dir / "constants.json", constants))
    return written
