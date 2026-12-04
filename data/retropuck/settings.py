"""Runtime settings read from the environment."""

import os

DEFAULT_DATABASE_URL = "postgresql+psycopg://retropuck:retropuck@localhost:5432/retropuck"


def database_url() -> str:
    """Return the SQLAlchemy URL for the main database."""
    return os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL)


def strict_models() -> bool:
    """Source models reject unknown keys when RETROPUCK_STRICT=1 (set by the test suite)."""
    return os.environ.get("RETROPUCK_STRICT") == "1"


def nst_api_key() -> str | None:
    """Natural Stat Trick data API key. Secret: never log, store or commit it."""
    return os.environ.get("NST_API_KEY") or None
