from typing import Any

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

from retropuck.settings import strict_models

JsonObject = dict[str, Any]


class NhlModel(BaseModel):
    """Base for NHL payload models: camelCase aliases, immutable, strict in tests."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        validate_by_name=True,
        validate_by_alias=True,
        frozen=True,
        extra="forbid" if strict_models() else "ignore",
    )


class Localized(BaseModel):
    """A localized string such as {"default": "Maple Leafs", "fr": "..."}; locales vary."""

    model_config = ConfigDict(frozen=True, extra="allow")
    default: str


class PeriodDescriptor(NhlModel):
    number: int
    period_type: str
    max_regulation_periods: int


class GameOutcome(NhlModel):
    last_period_type: str
    ot_periods: int | None = None
    tie: bool | None = None


def toi_to_seconds(toi: str) -> int:
    """'17:23' -> 1043. Minutes can exceed 59 for goalies in long overtime games."""
    minutes, seconds = toi.split(":")
    return int(minutes) * 60 + int(seconds)
