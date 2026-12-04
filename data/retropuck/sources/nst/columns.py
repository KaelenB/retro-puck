"""Expected NST table columns (after normalize_header) and their meanings.

Mappers compare a parsed table's columns with these sets and fail loudly on any difference,
so NST header changes surface as errors instead of silently dropped data."""

TEAM_TABLE_COLUMNS: tuple[str, ...] = (
    "rank",
    "team",
    "gp",
    "toi",
    "w",
    "l",
    "otl",
    "row",
    "points",
    "point_pct",
    "cf",
    "ca",
    "cf_pct",
    "ff",
    "fa",
    "ff_pct",
    "sf",
    "sa",
    "sf_pct",
    "gf",
    "ga",
    "gf_pct",
    "xgf",
    "xga",
    "xgf_pct",
    "scf",
    "sca",
    "scf_pct",
    "scsf",
    "scsa",
    "scsf_pct",
    "scgf",
    "scga",
    "scgf_pct",
    "scsh_pct",
    "scsv_pct",
    "hdcf",
    "hdca",
    "hdcf_pct",
    "hdsf",
    "hdsa",
    "hdsf_pct",
    "hdgf",
    "hdga",
    "hdgf_pct",
    "hdsh_pct",
    "hdsv_pct",
    "mdcf",
    "mdca",
    "mdcf_pct",
    "mdsf",
    "mdsa",
    "mdsf_pct",
    "mdgf",
    "mdga",
    "mdgf_pct",
    "mdsh_pct",
    "mdsv_pct",
    "ldcf",
    "ldca",
    "ldcf_pct",
    "ldsf",
    "ldsa",
    "ldsf_pct",
    "ldgf",
    "ldga",
    "ldgf_pct",
    "ldsh_pct",
    "ldsv_pct",
    "sh_pct",
    "sv_pct",
    "pdo",
)
# Columns that identify the row rather than measure something.
TEAM_KEY_COLUMNS = frozenset({"rank", "team"})
TEAM_STAT_COLUMNS: tuple[str, ...] = tuple(
    c for c in TEAM_TABLE_COLUMNS if c not in TEAM_KEY_COLUMNS
)

_BASE = {
    "c": "shot attempts (Corsi)",
    "f": "unblocked shot attempts (Fenwick)",
    "s": "shots on goal",
    "g": "goals",
    "xg": "expected goals",
    "sc": "scoring chances",
    "scs": "scoring-chance shots",
    "scg": "scoring-chance goals",
    "hdc": "high-danger chances",
    "hds": "high-danger shots",
    "hdg": "high-danger goals",
    "mdc": "medium-danger chances",
    "mds": "medium-danger shots",
    "mdg": "medium-danger goals",
    "ldc": "low-danger chances",
    "lds": "low-danger shots",
    "ldg": "low-danger goals",
}
_FIXED = {
    "gp": "Games played.",
    "toi": "Time on ice in minutes.",
    "w": "Wins.",
    "l": "Regulation losses.",
    "otl": "Overtime and shootout losses.",
    "row": "Regulation plus overtime wins.",
    "points": "Standings points.",
    "point_pct": "Points percentage (0-1).",
    "sh_pct": "Shooting percentage.",
    "sv_pct": "Save percentage.",
    "pdo": "PDO: shooting percentage plus save percentage (1.000 = average).",
}


def describe(col: str) -> str:
    """Human description used as the Postgres column comment."""
    if col in _FIXED:
        return _FIXED[col]
    for suffix, template in (
        ("f_pct", "{} for share, percent."),
        ("sh_pct", "Shooting percentage on {}."),
        ("sv_pct", "Save percentage against {}."),
        ("f", "{} for."),
        ("a", "{} against."),
    ):
        stem = col.removesuffix(suffix)
        if suffix in ("sh_pct", "sv_pct"):
            if col.endswith(suffix):
                for key in (stem, stem + "c"):
                    if key in _BASE:
                        return template.format(_BASE[key])
        elif col.endswith(suffix) and stem in _BASE:
            text = _BASE[stem]
            return template.format(text[0].upper() + text[1:])
    raise KeyError(col)
