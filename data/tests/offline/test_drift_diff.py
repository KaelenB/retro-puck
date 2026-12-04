from retropuck.drift import diff_keys


def test_diff_keys_reports_added_and_missing() -> None:
    fixture = {"a": 1, "b": {"c": "x"}, "items": [{"id": 1}]}
    live = {"a": 1, "b": {"d": "y"}, "items": [{"id": 2, "new": True}]}
    assert diff_keys(fixture, live) == ["+.b.d", "+.items[].new", "-.b.c"]


def test_diff_keys_reports_retyped_but_not_newly_null() -> None:
    fixture = {"a": 1, "b": "x"}
    live = {"a": "1", "b": None}
    assert diff_keys(fixture, live) == ["~.a: number -> str"]


def test_diff_keys_identical_is_empty() -> None:
    body = {"x": [{"y": 1.5}]}
    assert diff_keys(body, body) == []
