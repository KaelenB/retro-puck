"""Shape comparison between a recorded fixture and a live payload."""

from typing import Any


def _shape(value: Any, path: str, out: dict[str, set[str]]) -> None:
    if isinstance(value, dict):
        for key, child in value.items():  # pyright: ignore[reportUnknownVariableType]
            child_path = f"{path}.{key}"
            out.setdefault(child_path, set()).add(_type_name(child))
            _shape(child, child_path, out)
    elif isinstance(value, list):
        for item in value:  # pyright: ignore[reportUnknownVariableType]
            _shape(item, f"{path}[]", out)


def _type_name(value: Any) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "bool"
    if isinstance(value, int | float):
        return "number"
    return type(value).__name__


def shape(value: Any) -> dict[str, set[str]]:
    """Map of every key path (lists flattened as []) to the JSON types seen there."""
    out: dict[str, set[str]] = {}
    _shape(value, "", out)
    return out


def diff_keys(fixture: Any, live: Any) -> list[str]:
    """'+path' added in live, '-path' missing from live, '~path: a -> b' new non-null type."""
    before, after = shape(fixture), shape(live)
    report = [f"+{p}" for p in sorted(after.keys() - before.keys())]
    report += [f"-{p}" for p in sorted(before.keys() - after.keys())]
    for p in sorted(before.keys() & after.keys()):
        new = after[p] - before[p] - {"null"}
        if new:
            report.append(f"~{p}: {'/'.join(sorted(before[p]))} -> {'/'.join(sorted(new))}")
    return report
