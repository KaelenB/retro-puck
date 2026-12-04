"""Alembic environment. The URL comes from `sqlalchemy.url` if set, else DATABASE_URL."""

from alembic import context
from sqlalchemy import create_engine

from retropuck.db.tables import metadata
from retropuck.settings import database_url

config = context.config
url = config.get_main_option("sqlalchemy.url") or database_url()


def run_migrations_online() -> None:
    engine = create_engine(url)
    with engine.begin() as conn:
        context.configure(connection=conn, target_metadata=metadata, include_schemas=True)
        with context.begin_transaction():
            context.run_migrations()
    engine.dispose()


run_migrations_online()
