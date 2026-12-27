"""Sin Postgres estas pruebas se saltan en local. En CI eso escondería un problema: fallan."""

from __future__ import annotations

import os

import psycopg
import pytest

from quindara.db.migrate import obtener_database_url


@pytest.fixture(scope="session", autouse=True)
def postgres_obligatorio_en_ci() -> None:
    if os.environ.get("CI"):
        psycopg.connect(obtener_database_url(), connect_timeout=3).close()
