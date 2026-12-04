"""NST data API pages we depend on. Parameters mirror the website's; the key is added by the
client and never appears here. The initial entries are NST's own sample requests."""

from dataclasses import dataclass, field


@dataclass(frozen=True, slots=True)
class NstEndpoint:
    name: str
    page: str
    params: dict[str, str] = field(default_factory=dict[str, str])


NST_ENDPOINTS: list[NstEndpoint] = [
    NstEndpoint("game_20172018_21138", "game", {"season": "20172018", "game": "21138"}),
    NstEndpoint(
        "teamtable_20122013_5v4",
        "teamtable",
        {
            "fromseason": "20122013",
            "thruseason": "20122013",
            "stype": "2",
            "sit": "5v4",
            "score": "all",
            "rate": "n",
            "team": "all",
            "loc": "B",
            "gpf": "410",
            "fd": "",
            "td": "",
        },
    ),
    NstEndpoint(
        "playerreport_8460492_20102011_4v5_oi",
        "playerreport",
        {
            "fromseason": "20102011",
            "thruseason": "20102011",
            "stype": "2",
            "sit": "4v5",
            "stdoi": "oi",
            "rate": "n",
            "v": "p",
            "playerid": "8460492",
        },
    ),
    NstEndpoint(
        "playerreport_8466339_20112012_ev_oi_teammates",
        "playerreport",
        {
            "fromseason": "20112012",
            "thruseason": "20112012",
            "stype": "2",
            "sit": "ev",
            "stdoi": "oi",
            "rate": "n",
            "v": "t",
            "playerid": "8466339",
        },
    ),
    NstEndpoint(
        "games_tor_20122013_playoffs_5v5",
        "games",
        {
            "fromseason": "20122013",
            "thruseason": "20122013",
            "stype": "3",
            "sit": "5v5",
            "loc": "B",
            "team": "TOR",
            "team2": "All",
            "rate": "n",
        },
    ),
    NstEndpoint(
        "playerteams_20082009_3v3_oi_rates",
        "playerteams",
        {
            "fromseason": "20082009",
            "thruseason": "20082009",
            "stype": "2",
            "sit": "3v3",
            "score": "all",
            "stdoi": "oi",
            "rate": "y",
            "team": "ALL",
            "pos": "S",
            "loc": "B",
            "toi": "0",
            "gpfilt": "none",
            "fd": "",
            "td": "",
            "tgp": "410",
            "lines": "single",
            "draftteam": "ALL",
        },
    ),
    NstEndpoint(
        "teamtable_20232024_5v5_counts",
        "teamtable",
        {
            "fromseason": "20232024",
            "thruseason": "20232024",
            "stype": "2",
            "sit": "5v5",
            "score": "all",
            "rate": "n",
            "team": "all",
            "loc": "B",
            "gpf": "410",
            "fd": "",
            "td": "",
        },
    ),
    *[
        NstEndpoint(
            f"playerteams_20232024_5v5_{label}",
            "playerteams",
            {
                "fromseason": "20232024",
                "thruseason": "20232024",
                "stype": "2",
                "sit": "5v5",
                "score": "all",
                "stdoi": stdoi,
                "rate": "n",
                "team": "ALL",
                "pos": pos,
                "loc": "B",
                "toi": "0",
                "gpfilt": "none",
                "fd": "",
                "td": "",
                "tgp": "410",
                "lines": "single",
                "draftteam": "ALL",
            },
        )
        for label, stdoi, pos in (
            ("std_skaters", "std", "S"),
            ("oi_skaters", "oi", "S"),
            ("goalies", "g", "G"),
        )
    ],
]
