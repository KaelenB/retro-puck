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
# Standings columns NST leaves out of playoff team tables (seen 2026-12): stored as null there.
TEAM_STANDINGS_COLUMNS: tuple[str, ...] = ("otl", "row", "points", "point_pct")
TEAM_PLAYOFF_COLUMNS: tuple[str, ...] = tuple(
    c for c in TEAM_TABLE_COLUMNS if c not in TEAM_STANDINGS_COLUMNS
)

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


# --- player tables (playerteams.php) ---------------------------------------------------------

SKATER_STD_COLUMNS: tuple[str, ...] = (
    "rank", "player", "team", "position", "gp", "toi", "goals", "total_assists",
    "first_assists", "second_assists", "total_points", "ipp", "shots", "sh_pct", "ixg", "icf",
    "iff", "iscf", "ihdcf", "rush_attempts", "rebounds_created", "pim", "total_penalties",
    "minor", "major", "misconduct", "penalties_drawn", "giveaways", "takeaways", "hits",
    "hits_taken", "shots_blocked", "faceoffs_won", "faceoffs_lost", "faceoffs_pct",
)  # fmt: skip
SKATER_OI_COLUMNS: tuple[str, ...] = (
    "rank", "player", "team", "position", "gp", "toi", "cf", "ca", "cf_pct", "ff", "fa",
    "ff_pct", "sf", "sa", "sf_pct", "gf", "ga", "gf_pct", "xgf", "xga", "xgf_pct", "scf", "sca",
    "scf_pct", "hdcf", "hdca", "hdcf_pct", "hdgf", "hdga", "hdgf_pct", "mdcf", "mdca",
    "mdcf_pct", "mdgf", "mdga", "mdgf_pct", "ldcf", "ldca", "ldcf_pct", "ldgf", "ldga",
    "ldgf_pct", "on_ice_sh_pct", "on_ice_sv_pct", "pdo", "off_zone_starts", "neu_zone_starts",
    "def_zone_starts", "on_the_fly_starts", "off_zone_start_pct", "off_zone_faceoffs",
    "neu_zone_faceoffs", "def_zone_faceoffs", "off_zone_faceoff_pct",
)  # fmt: skip
GOALIE_COLUMNS: tuple[str, ...] = (
    "rank", "player", "team", "gp", "toi", "shots_against", "saves", "goals_against", "sv_pct",
    "gaa", "gsaa", "xg_against", "hd_shots_against", "hd_saves", "hd_goals_against",
    "hdsv_pct", "hdgaa", "hdgsaa", "md_shots_against", "md_saves", "md_goals_against",
    "mdsv_pct", "mdgaa", "mdgsaa", "ld_shots_against", "ld_saves", "ld_goals_against",
    "ldsv_pct", "ldgaa", "ldgsaa", "rush_attempts_against", "rebound_attempts_against",
    "avg_shot_distance", "avg_goal_distance",
)  # fmt: skip

PLAYER_KEY_COLUMNS = frozenset({"rank", "player", "team", "position"})


def _stats(cols: tuple[str, ...]) -> tuple[str, ...]:
    return tuple(c for c in cols if c not in PLAYER_KEY_COLUMNS)


SKATER_STD_STAT_COLUMNS = _stats(SKATER_STD_COLUMNS)
SKATER_OI_STAT_COLUMNS = _stats(SKATER_OI_COLUMNS)
GOALIE_STAT_COLUMNS = _stats(GOALIE_COLUMNS)

_DANGER = {"hd": "high-danger", "md": "medium-danger", "ld": "low-danger"}
_PLAYER_FIXED = {
    "goals": "Goals.",
    "total_assists": "Assists.",
    "first_assists": "Primary assists.",
    "second_assists": "Secondary assists.",
    "total_points": "Points.",
    "ipp": "Individual points percentage: share of on-ice goals with a point.",
    "shots": "Shots on goal.",
    "ixg": "Individual expected goals.",
    "icf": "Individual shot attempts.",
    "iff": "Individual unblocked shot attempts.",
    "iscf": "Individual scoring chances.",
    "ihdcf": "Individual high-danger chances.",
    "rush_attempts": "Rush shot attempts.",
    "rebounds_created": "Rebounds created.",
    "pim": "Penalty minutes.",
    "total_penalties": "Penalties taken.",
    "minor": "Minor penalties.",
    "major": "Major penalties.",
    "misconduct": "Misconduct penalties.",
    "penalties_drawn": "Penalties drawn.",
    "giveaways": "Giveaways.",
    "takeaways": "Takeaways.",
    "hits": "Hits.",
    "hits_taken": "Hits taken.",
    "shots_blocked": "Shots blocked.",
    "faceoffs_won": "Faceoffs won.",
    "faceoffs_lost": "Faceoffs lost.",
    "faceoffs_pct": "Faceoff win percentage.",
    "on_ice_sh_pct": "On-ice shooting percentage.",
    "on_ice_sv_pct": "On-ice save percentage.",
    "off_zone_starts": "Shifts started in the offensive zone.",
    "neu_zone_starts": "Shifts started in the neutral zone.",
    "def_zone_starts": "Shifts started in the defensive zone.",
    "on_the_fly_starts": "Shifts started on the fly.",
    "off_zone_start_pct": "Offensive-zone start percentage.",
    "off_zone_faceoffs": "On-ice offensive-zone faceoffs.",
    "neu_zone_faceoffs": "On-ice neutral-zone faceoffs.",
    "def_zone_faceoffs": "On-ice defensive-zone faceoffs.",
    "off_zone_faceoff_pct": "Offensive-zone faceoff percentage.",
    "shots_against": "Shots against.",
    "saves": "Saves.",
    "goals_against": "Goals against.",
    "gaa": "Goals-against average.",
    "gsaa": "Goals saved above average.",
    "xg_against": "Expected goals against.",
    "rush_attempts_against": "Rush attempts against.",
    "rebound_attempts_against": "Rebound attempts against.",
    "avg_shot_distance": "Average shot distance against, in feet.",
    "avg_goal_distance": "Average goal distance against, in feet.",
}


def describe_player(col: str, *, on_ice: bool = False) -> str:
    """Column comment for the player tables. On-ice team stats get an 'On ice:' prefix."""
    if col in _PLAYER_FIXED:
        return _PLAYER_FIXED[col]
    for prefix, danger in _DANGER.items():
        for suffix, text in (
            ("_shots_against", "{} shots against."),
            ("_saves", "{} saves."),
            ("_goals_against", "{} goals against."),
            ("gaa", "{} goals-against average."),
            ("gsaa", "{} goals saved above average."),
        ):
            if col == prefix + suffix:
                return text.format(danger[0].upper() + danger[1:])
    text = describe(col)
    return f"On ice: {text[0].lower()}{text[1:]}" if on_ice and col not in _FIXED else text
