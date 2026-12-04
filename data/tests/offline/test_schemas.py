import json
import os
import subprocess
import sys
from pathlib import Path

from retropuck.importers.nst import DEFAULT_SITUATIONS
from retropuck.schemas import export_schemas
from retropuck.sources.nhl.models import MODEL_FOR
from retropuck.sources.nst.columns import TEAM_STAT_COLUMNS


def _read_all(d: Path) -> dict[str, bytes]:
    return {p.name: p.read_bytes() for p in sorted(d.iterdir())}


def test_export_writes_one_schema_per_model(tmp_path: Path) -> None:
    export_schemas(tmp_path)
    names = {p.name for p in tmp_path.iterdir()}
    assert names == {f"{k}.schema.json" for k in MODEL_FOR} | {"constants.json"}


def test_schema_title_matches_model(tmp_path: Path) -> None:
    export_schemas(tmp_path)
    schema = json.loads((tmp_path / "boxscore.schema.json").read_text())
    assert schema["title"] == "Boxscore"


def test_constants(tmp_path: Path) -> None:
    export_schemas(tmp_path)
    consts = json.loads((tmp_path / "constants.json").read_text())
    assert consts["nstSituations"] == list(DEFAULT_SITUATIONS)
    assert consts["nstTeamStatColumns"] == list(TEAM_STAT_COLUMNS)


def test_export_is_deterministic(tmp_path: Path) -> None:
    export_schemas(tmp_path / "a")
    export_schemas(tmp_path / "b")
    assert _read_all(tmp_path / "a") == _read_all(tmp_path / "b")


def test_export_ignores_strict_mode(tmp_path: Path) -> None:
    for name, strict in (("strict", "1"), ("loose", "")):
        env = {**os.environ, "RETROPUCK_STRICT": strict}
        subprocess.run(
            [sys.executable, "-m", "retropuck.cli", "export-schemas", str(tmp_path / name)],
            check=True,
            env=env,
        )
    assert _read_all(tmp_path / "strict") == _read_all(tmp_path / "loose")
