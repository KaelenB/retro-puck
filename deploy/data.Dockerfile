# retropuck data layer: migrations (alembic) and the acquisition runner (retropuck acquire).
FROM ghcr.io/astral-sh/uv:python3.14-trixie-slim AS build
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_NO_DEV=1 UV_PYTHON_DOWNLOADS=0
WORKDIR /app
COPY data/pyproject.toml data/uv.lock ./
RUN uv sync --locked --no-install-project
COPY data/ ./
RUN uv sync --locked

FROM python:3.14-slim-trixie
RUN useradd --system --uid 10001 --home /app retropuck
WORKDIR /app
COPY --from=build --chown=retropuck:retropuck /app /app
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1
USER retropuck
ENTRYPOINT ["retropuck"]
CMD ["acquire"]
