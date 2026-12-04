"""Runtime settings read from the environment."""

import os

DEFAULT_DATABASE_URL = "postgresql+psycopg://retropuck:retropuck@localhost:5432/retropuck"


def database_url() -> str:
    """Return the SQLAlchemy URL for the main database."""
    return os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL)
