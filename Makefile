.PHONY: types

# Regenerate packages/db-types from the migrated schema and the pydantic source models.
# Uses DATABASE_URL (default: the local retropuck database).
types:
	cd data && uv run alembic upgrade head
	cd data && uv run retropuck export-schemas ../packages/db-types/.schemas
	npm run generate -w packages/db-types
