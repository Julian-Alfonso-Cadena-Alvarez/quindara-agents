# API del chat en vivo. La página se publica aparte, en Cloudflare Pages.
FROM ghcr.io/astral-sh/uv:0.14.0 AS uv

FROM python:3.12-slim
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never PYTHONUNBUFFERED=1
WORKDIR /app

COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project --no-cache

COPY README.md LICENSE ./
COPY src src
# Migraciones, lineamientos y el generador, que renueva los datos cada día.
COPY data data
RUN uv sync --locked --no-dev --no-cache && useradd --no-create-home quindara
USER quindara

ENV PATH=/app/.venv/bin:$PATH PYTHONPATH=/app/data PORT=8000
EXPOSE 8000
# `exec`: uvicorn recibe la señal de apagado. Un solo proceso: el límite de fallos está en memoria.
CMD ["sh", "-c", "exec uvicorn quindara.api.app:app --host 0.0.0.0 --port $PORT --no-access-log"]
