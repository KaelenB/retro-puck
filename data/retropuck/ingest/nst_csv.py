"""NST CSV exports. The table type comes from the header row; season, game type and situation
come from the caller because the export doesn't carry them. Nothing is guessed."""

import csv
import hashlib
import io
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from sqlalchemy import Connection, select, update
from sqlalchemy.dialects.postgresql import insert

from retropuck.acq.ledger import NST_PAGE_COST, NST_TEAMTABLE, WorkItem, insert_items, nst_key
from retropuck.db import tables as t
from retropuck.db.load import upsert
from retropuck.mappers import nhl as nhl_m
from retropuck.mappers.nst import NstShapeError, map_team_season
from retropuck.sources.nst.columns import TEAM_TABLE_COLUMNS
from retropuck.sources.nst.parse import Cell, NstParseError, NstTable, normalize_header
from retropuck.xref.teams import record_unmatched, team_ids_for

MAX_UNMATCHED = 2
_CLOCK = re.compile(r"^(\d+):([0-5]\d)$")


class IngestError(Exception):
    """The file can't be loaded as given; the message says why."""


@dataclass(frozen=True, slots=True)
class IngestResult:
    path: Path
    status: Literal["loaded", "duplicate", "skipped"]
    reason: str | None = None
    rows: int = 0


def _dedupe(headers: list[str]) -> list[str]:
    seen: dict[str, int] = {}
    out: list[str] = []
    for h in headers:
        seen[h] = seen.get(h, 0) + 1
        out.append(h if seen[h] == 1 else f"{h}_{seen[h]}")
    return out


def detect_kind(columns: list[str]) -> str | None:
    """The NST table a normalised header row belongs to; the rank column is optional."""
    if set(columns) | {"rank"} == set(TEAM_TABLE_COLUMNS):
        return "teamtable"
    return None


def _cell(text: str) -> Cell:
    """CSV exports show TOI as mm:ss; the HTML carries minutes in data-sort. Match the HTML."""
    m = _CLOCK.match(text.strip())
    sort = f"{int(m[1]) + int(m[2]) / 60:.4f}" if m else None
    return Cell(text=text.strip(), sort=sort, href=None)


def csv_to_table(text: str) -> NstTable:
    reader = csv.reader(io.StringIO(text))
    try:
        header = next(reader)
    except StopIteration:
        raise IngestError("empty file") from None
    columns = _dedupe([normalize_header(h) for h in header])
    rows: list[dict[str, Cell]] = []
    for n, record in enumerate(reader, start=2):
        if not any(v.strip() for v in record):
            continue
        if len(record) != len(columns):
            raise IngestError(f"line {n} has {len(record)} fields, header has {len(columns)}")
        row = {c: _cell(v) for c, v in zip(columns, record, strict=True)}
        row.setdefault("rank", Cell(text=str(len(rows) + 1), sort=None, href=None))
        rows.append(row)
    if "rank" not in columns:
        columns = ["rank", *columns]
    return NstTable(columns, rows)


def _season_teams(conn: Connection, season_id: int) -> set[int]:
    return set(
        conn.execute(
            select(t.team_season.c.team_id).where(t.team_season.c.season_id == season_id)
        ).scalars()
    )


def _load_teamtable(
    conn: Connection, table: NstTable, *, season_id: int, game_type: int, situation: str
) -> int:
    rows, unmatched = map_team_season(
        table,
        season_id=season_id,
        game_type=game_type,
        situation=situation,
        team_ids=team_ids_for(conn, "nst"),
    )
    if len(unmatched) > MAX_UNMATCHED:
        raise IngestError(f"teams don't match season {season_id}: {len(unmatched)} unknown names")
    expected = _season_teams(conn, season_id)
    if expected:
        got = {r["team_id"] for r in rows}
        if not got <= expected or len(table.rows) != len(expected):
            raise IngestError(
                f"teams don't match season {season_id}: file has {len(table.rows)} teams, "
                f"{len(got - expected)} not in that season; the season has {len(expected)}"
            )
    upsert(conn, t.season, [nhl_m.map_season_stub(season_id)], update=False)
    count = upsert(conn, t.nst_team_season, rows)
    record_unmatched(conn, "nst", unmatched, season_id)
    return count


def _mark_ledger(conn: Connection, season_id: int, game_type: int, situation: str) -> None:
    key = nst_key(season_id, game_type, situation)
    insert_items(conn, [WorkItem("nst", NST_TEAMTABLE, season_id, key, NST_PAGE_COST)])
    conn.execute(
        update(t.work_item)
        .where(t.work_item.c.dataset == NST_TEAMTABLE, t.work_item.c.key == key)
        .values(status="done", fulfilled_by="file", last_error=None, note=None)
    )


def ingest_file(
    conn: Connection, path: Path, *, season_id: int, game_type: int, situation: str
) -> IngestResult:
    data = path.read_bytes()
    sha = hashlib.sha256(data).hexdigest()
    if conn.execute(select(t.nst_file.c.id).where(t.nst_file.c.sha256 == sha)).first():
        return IngestResult(path, "duplicate", "already ingested")
    text = data.decode("utf-8-sig")
    try:
        with conn.begin_nested():
            table = csv_to_table(text)
            kind = detect_kind(table.columns)
            if kind is None:
                raise IngestError("not a known NST table (headers don't match any table type)")
            rows = _load_teamtable(
                conn, table, season_id=season_id, game_type=game_type, situation=situation
            )
            conn.execute(
                insert(t.nst_file).values(
                    sha256=sha,
                    filename=path.name,
                    kind=kind,
                    params={"season": season_id, "game_type": game_type, "situation": situation},
                    body=text,
                )
            )
            _mark_ledger(conn, season_id, game_type, situation)
    except (IngestError, NstShapeError, NstParseError) as exc:
        return IngestResult(path, "skipped", str(exc))
    return IngestResult(path, "loaded", None, rows)


def csv_files(paths: list[Path]) -> list[Path]:
    """Files as given, plus every *.csv under any folder, in a stable order."""
    out: list[Path] = []
    for p in paths:
        out.extend(sorted(p.rglob("*.csv")) if p.is_dir() else [p])
    return out
