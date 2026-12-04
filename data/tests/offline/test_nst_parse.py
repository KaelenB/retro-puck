import pytest

from retropuck.fixtures import NST_FIXTURE_DIR
from retropuck.sources.nst.parse import (
    Cell,
    NstParseError,
    normalize_header,
    parse_table,
    player_id_from_href,
    to_number,
)


def page(name: str) -> str:
    return (NST_FIXTURE_DIR / f"{name}.html").read_text()


@pytest.mark.parametrize(
    ("raw", "norm"),
    [
        ("CF%", "cf_pct"),
        ("xGF/60", "xgf_per60"),
        ("Point %", "point_pct"),
        ("TOI/GP", "toi_per_gp"),
        ("On-Ice SH%", "on_ice_sh_pct"),
        ("Total Assists", "total_assists"),
        ("", "rank"),
        ("Faceoffs %", "faceoffs_pct"),
        ("iHDCF", "ihdcf"),
    ],
)
def test_normalize_header(raw: str, norm: str) -> None:
    assert normalize_header(raw) == norm


def test_teamtable_columns() -> None:
    t = parse_table(page("teamtable_20122013_5v4"), "teams")
    assert t.columns[:13] == [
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
    ]
    assert len(t.rows) == 30


def test_toi_uses_data_sort() -> None:
    t = parse_table(page("teamtable_20122013_5v4"), "teams")
    pit = next(r for r in t.rows if r["team"].text == "Pittsburgh Penguins")
    assert to_number(pit["toi"]) == pytest.approx(252.4167)
    assert to_number(pit["gp"]) == 48


def test_dash_is_null() -> None:
    assert to_number(Cell("-", None, None)) is None
    assert to_number(Cell("", None, None)) is None
    assert to_number(Cell("51.22%", None, None)) == pytest.approx(51.22)
    assert to_number(Cell("1,234", None, None)) == 1234


def test_player_id_from_link() -> None:
    t = parse_table(page("playerteams_20082009_3v3_oi_rates"), "players")
    brisebois = next(r for r in t.rows if r["player"].text == "Patrice Brisebois")
    assert player_id_from_href(brisebois["player"].href) == 8445739


def test_player_id_absent() -> None:
    assert player_id_from_href(None) is None
    assert player_id_from_href("teamreport.php?team=TOR") is None


def test_missing_table_raises() -> None:
    with pytest.raises(NstParseError, match="nope"):
        parse_table(page("teamtable_20122013_5v4"), "nope")


def test_duplicate_headers_are_suffixed() -> None:
    html = (
        "<table id=t><thead><tr><th>CF</th><th>CF</th></tr></thead>"
        "<tbody><tr><td>1</td><td>2</td></tr></tbody></table>"
    )
    t = parse_table(html, "t")
    assert t.columns == ["cf", "cf_2"]
