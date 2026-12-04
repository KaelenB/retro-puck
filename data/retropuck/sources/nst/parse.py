"""Parse Natural Stat Trick HTML tables into cells with normalized column names."""

import re
from dataclasses import dataclass
from typing import Any, cast
from urllib.parse import parse_qs, urlsplit

import lxml.html


# lxml's element API is untyped; keep it inside these helpers.
def _els(el: Any, path: str) -> list[Any]:
    return cast(list[Any], el.xpath(path))


def _strs(el: Any, path: str) -> list[str]:
    return [str(v) for v in cast(list[object], el.xpath(path))]


def _text(el: Any) -> str:
    return " ".join(str(el.text_content()).split())


def _attr(el: Any, name: str) -> str | None:
    value = el.get(name)
    return None if value is None else str(value)


class NstParseError(Exception):
    """The page does not contain the expected table structure."""


@dataclass(frozen=True, slots=True)
class Cell:
    text: str
    sort: str | None
    href: str | None


@dataclass(frozen=True, slots=True)
class NstTable:
    columns: list[str]
    rows: list[dict[str, Cell]]


_REPLACEMENTS = (("%", " pct"), ("/60", " per60"), ("/gp", " per gp"), ("/", " per "))


def normalize_header(header: str) -> str:
    """'CF%' -> cf_pct, 'xGF/60' -> xgf_per60, 'On-Ice SH%' -> on_ice_sh_pct, '' -> rank."""
    h = " ".join(header.split()).strip().lower()
    if not h:
        return "rank"
    for old, new in _REPLACEMENTS:
        h = h.replace(old, new)
    h = re.sub(r"[^a-z0-9]+", "_", h).strip("_")
    return h


def parse_table(html: str, table_id: str) -> NstTable:
    doc: Any = lxml.html.fromstring(html)  # pyright: ignore[reportUnknownMemberType]
    found = _els(doc, f"//table[@id='{table_id}']")
    if not found:
        raise NstParseError(f"table id={table_id!r} not found")
    table = found[0]
    headers = [normalize_header(_text(th)) for th in _els(table, "./thead//th")]
    if not headers:
        raise NstParseError(f"table id={table_id!r} has no header row")
    columns = _dedupe(headers)
    rows: list[dict[str, Cell]] = []
    for tr in _els(table, "./tbody/tr"):
        tds = _els(tr, "./td")
        if len(tds) != len(columns):
            raise NstParseError(
                f"table id={table_id!r}: row has {len(tds)} cells, header has {len(columns)}"
            )
        rows.append({col: _cell(td) for col, td in zip(columns, tds, strict=True)})
    return NstTable(columns, rows)


def _dedupe(headers: list[str]) -> list[str]:
    seen: dict[str, int] = {}
    out: list[str] = []
    for h in headers:
        seen[h] = seen.get(h, 0) + 1
        out.append(h if seen[h] == 1 else f"{h}_{seen[h]}")
    return out


def _cell(td: Any) -> Cell:
    links = _strs(td, ".//a/@href")
    sort = _attr(td, "data-sort")
    return Cell(
        text=_text(td),
        sort=sort,
        href=links[0] if links else None,
    )


def to_number(cell: Cell) -> float | None:
    raw = cell.sort if cell.sort not in (None, "") else cell.text
    assert raw is not None
    raw = raw.strip().replace(",", "").rstrip("%")
    if raw in ("", "-", "--"):
        return None
    try:
        return float(raw)
    except ValueError as exc:
        raise NstParseError(f"not a number: {cell.text!r}") from exc


def player_id_from_href(href: str | None) -> int | None:
    if not href:
        return None
    values = parse_qs(urlsplit(href).query).get("playerid")
    return int(values[0]) if values and values[0].isdigit() else None
