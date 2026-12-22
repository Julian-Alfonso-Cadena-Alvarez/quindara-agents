"""Generador contra un Postgres real.

Crea una base temporal en el servidor de DATABASE_URL, la migra y la puebla, y la borra al final.
Si no hay Postgres alcanzable (como en el CI), las pruebas se saltan.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterator

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import make_conninfo

from generator.base import contar_filas, mora_de_personajes, poblar, vacaciones_de_personajes
from generator.generacion import DatosSinteticos, generar
from generator.personajes import (
    CLIENTA_AL_DIA,
    CLIENTE_MORA_45,
    CLIENTE_MORA_120,
    COLABORADORA_VACACIONES,
)
from quindara.config import ZONA_HORARIA, hoy
from quindara.db.conexion import conectar
from quindara.db.migrate import obtener_database_url

# Hoy en Bogotá: así la mora calculada con `current_date` debe dar la exacta.
FECHA = hoy()


@pytest.fixture(scope="module")
def base_temporal() -> Iterator[str]:
    try:
        url = obtener_database_url()
        admin = psycopg.connect(make_conninfo(url, connect_timeout=3), autocommit=True)
    except (RuntimeError, psycopg.OperationalError) as error:
        pytest.skip(f"Postgres no disponible: {error}")
    nombre = f"quindara_prueba_{uuid.uuid4().hex[:8]}"
    with admin:
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(nombre)))
        try:
            yield make_conninfo(url, dbname=nombre)
        finally:
            admin.execute(
                sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(nombre))
            )


@pytest.fixture(scope="module")
def poblada(base_temporal: str) -> tuple[str, DatosSinteticos]:
    datos = generar(FECHA)
    # Dos veces: la segunda vacía y repuebla sin errores de llaves duplicadas.
    poblar(base_temporal, datos)
    poblar(base_temporal, datos)
    return base_temporal, datos


def test_conteos_por_tabla(poblada: tuple[str, DatosSinteticos]) -> None:
    conninfo, datos = poblada
    esperados = {tabla: len(filas) for tabla, filas in datos.tablas().items()}
    esperados["solicitudes_vacaciones"] = 0
    assert contar_filas(conninfo) == esperados


def test_mora_y_vacaciones_de_personajes_en_sql(poblada: tuple[str, DatosSinteticos]) -> None:
    conninfo, _ = poblada
    assert mora_de_personajes(conninfo, FECHA) == {
        CLIENTA_AL_DIA.persona_id: 0,
        CLIENTE_MORA_45.persona_id: 45,
        CLIENTE_MORA_120.persona_id: 120,
    }
    assert vacaciones_de_personajes(conninfo) == {COLABORADORA_VACACIONES.persona_id: 12}


def test_identity_continua_despues_del_maximo(poblada: tuple[str, DatosSinteticos]) -> None:
    conninfo, datos = poblada
    with conectar(conninfo) as conn:
        fila = conn.execute(
            "INSERT INTO clientes (nombre, documento_enmascarado) VALUES ('Prueba', '****0000') "
            "RETURNING id"
        ).fetchone()
        conn.rollback()
    assert fila is not None
    assert fila[0] == len(datos.clientes) + 1


def test_estados_y_pagos_coherentes_en_sql(poblada: tuple[str, DatosSinteticos]) -> None:
    conninfo, _ = poblada
    with conectar(conninfo) as conn:
        incoherentes = conn.execute(
            """
            SELECT cr.id
            FROM creditos cr
            JOIN cuotas cu ON cu.credito_id = cr.id
            LEFT JOIN (SELECT credito_id, sum(valor) AS pagado FROM pagos GROUP BY credito_id) p
                   ON p.credito_id = cr.id
            GROUP BY cr.id, cr.estado, p.pagado
            HAVING coalesce(p.pagado, 0) <> sum(cu.valor) FILTER (WHERE cu.estado = 'pagada')
                       AND count(*) FILTER (WHERE cu.estado = 'pagada') > 0
                OR (cr.estado = 'cancelado') <> bool_and(cu.estado = 'pagada')
                OR (cr.estado = 'en_mora') <> bool_or(cu.estado = 'vencida')
            """
        ).fetchall()
    assert incoherentes == []


def test_conexion_de_la_aplicacion_en_bogota(poblada: tuple[str, DatosSinteticos]) -> None:
    conninfo, _ = poblada
    with conectar(conninfo) as conn:
        fila = conn.execute("SHOW timezone").fetchone()
    assert fila is not None
    assert fila[0] == ZONA_HORARIA


def test_mora_de_personajes_con_current_date(poblada: tuple[str, DatosSinteticos]) -> None:
    conninfo, _ = poblada
    with conectar(conninfo) as conn:
        filas = conn.execute(
            """
            SELECT cr.cliente_id,
                   coalesce(max(current_date - cu.vence) FILTER (WHERE cu.estado = 'vencida'), 0)
            FROM creditos cr
            JOIN cuotas cu ON cu.credito_id = cr.id
            WHERE cr.cliente_id IN (%s, %s, %s)
            GROUP BY cr.cliente_id
            """,
            (CLIENTA_AL_DIA.persona_id, CLIENTE_MORA_45.persona_id, CLIENTE_MORA_120.persona_id),
        ).fetchall()
    assert dict(filas) == {
        CLIENTA_AL_DIA.persona_id: 0,
        CLIENTE_MORA_45.persona_id: 45,
        CLIENTE_MORA_120.persona_id: 120,
    }
