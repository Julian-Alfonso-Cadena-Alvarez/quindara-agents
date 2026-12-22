"""Punto único de conexión a Postgres de la aplicación (siempre en la zona horaria de Quindara)."""

from __future__ import annotations

import psycopg
from psycopg import sql
from psycopg.rows import TupleRow

from quindara.config import ZONA_HORARIA

Conexion = psycopg.Connection[TupleRow]


def conectar(conninfo: str, *, autocommit: bool = False) -> Conexion:
    """Abre una conexión y fija `SET TIME ZONE` a la zona de Quindara para toda la sesión."""
    conn = psycopg.connect(conninfo, autocommit=autocommit)
    try:
        conn.execute(sql.SQL("SET TIME ZONE {}").format(sql.Literal(ZONA_HORARIA)))
        if not autocommit:
            conn.commit()
    except BaseException:
        conn.close()
        raise
    return conn
