"""Migraciones contra un Postgres real.

Se ejecutan sobre una base temporal creada en el servidor de DATABASE_URL y borrada al final.
Si no hay Postgres alcanzable (como en el CI), las pruebas se saltan.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterator

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import make_conninfo

from quindara.db.migrate import aplicar_migraciones, listar_migraciones, obtener_database_url

Migrada = tuple[str, list[str], list[str]]

CATALOGOS = {
    "canales_contacto": {"sms", "email", "whatsapp", "llamada"},
    "canales_pago": {"pse", "efectivo", "tarjeta", "debito_automatico", "corresponsal"},
    "canales_atencion": {"clientes", "interno"},
    "estados_credito": {"al_dia", "en_mora", "cancelado"},
    "estados_cuota": {"pendiente", "pagada", "vencida"},
    "estados_acuerdo": {"pendiente", "aprobado", "rechazado"},
    "estados_pqrs": {"radicada", "en_tramite", "resuelta", "cerrada"},
    "estados_solicitud_vacaciones": {"pendiente", "aprobada", "rechazada"},
}

TABLAS = set(CATALOGOS) | {
    "clientes",
    "clientes_canales",
    "creditos",
    "cuotas",
    "pagos",
    "acuerdos",
    "gestiones",
    "pqrs",
    "empleados",
    "vacaciones",
    "solicitudes_vacaciones",
    "nomina",
    "documentos",
    "sesiones",
    "codigos_acceso",
    "datos_del_dia",
    "uso_conversaciones",
    "uso_diario",
}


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
def migrada(base_temporal: str) -> Migrada:
    primera = aplicar_migraciones(base_temporal)
    segunda = aplicar_migraciones(base_temporal)
    return base_temporal, primera, segunda


def _crear_credito(conn: psycopg.Connection[tuple[object, ...]], estado: str) -> object:
    cliente = conn.execute(
        "INSERT INTO clientes (nombre, documento_enmascarado) VALUES ('Ana', '****1234') "
        "RETURNING id"
    ).fetchone()
    assert cliente is not None
    credito = conn.execute(
        "INSERT INTO creditos (cliente_id, producto, monto, tasa_ea, plazo_meses, estado) "
        "VALUES (%s, 'libre_inversion', 1000000, 0.25, 12, %s) RETURNING id",
        (cliente[0], estado),
    ).fetchone()
    assert credito is not None
    return credito[0]


def test_aplica_todas_y_la_segunda_vez_ninguna(migrada: Migrada) -> None:
    _, primera, segunda = migrada
    assert primera == [archivo.stem for archivo in listar_migraciones()]
    assert segunda == []


def test_existen_todas_las_tablas(migrada: Migrada) -> None:
    conninfo, _, _ = migrada
    with psycopg.connect(conninfo) as conn:
        filas = conn.execute(
            "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"
        ).fetchall()
    tablas = {fila[0] for fila in filas}
    assert tablas == TABLAS | {"schema_migrations"}


def test_embedding_es_vector_1536(migrada: Migrada) -> None:
    conninfo, _, _ = migrada
    with psycopg.connect(conninfo) as conn:
        fila = conn.execute(
            """
            SELECT format_type(a.atttypid, a.atttypmod)
            FROM pg_attribute a
            WHERE a.attrelid = 'documentos'::regclass AND a.attname = 'embedding'
            """
        ).fetchone()
    assert fila is not None
    assert fila[0] == "vector(1536)"


def test_catalogos_tienen_sus_filas_iniciales_activas(migrada: Migrada) -> None:
    conninfo, _, _ = migrada
    with psycopg.connect(conninfo) as conn:
        for tabla, esperados in CATALOGOS.items():
            filas = conn.execute(
                sql.SQL("SELECT codigo, activo FROM {}").format(sql.Identifier(tabla))
            ).fetchall()
            assert {fila[0] for fila in filas} == esperados, tabla
            assert all(fila[1] is True for fila in filas), tabla


def test_estado_inexistente_falla_por_fk(migrada: Migrada) -> None:
    conninfo, _, _ = migrada
    with (
        psycopg.connect(conninfo) as conn,
        pytest.raises(psycopg.errors.ForeignKeyViolation),
    ):
        _crear_credito(conn, "inventado")


def test_dos_solicitudes_de_vacaciones_del_mismo_empleado(migrada: Migrada) -> None:
    conninfo, _, _ = migrada
    with psycopg.connect(conninfo) as conn:
        empleado = conn.execute(
            "INSERT INTO empleados (nombre, cargo, area, fecha_ingreso) "
            "VALUES ('Laura', 'Analista', 'Riesgo', '2022-03-01') RETURNING id"
        ).fetchone()
        assert empleado is not None
        insertar = (
            "INSERT INTO solicitudes_vacaciones (empleado_id, desde, hasta, dias) "
            "VALUES (%s, %s, %s, %s)"
        )
        conn.execute(insertar, (empleado[0], "2027-01-10", "2027-01-14", 5))
        conn.execute(insertar, (empleado[0], "2027-03-01", "2027-03-03", 3))
        cuenta = conn.execute(
            "SELECT count(*) FROM solicitudes_vacaciones "
            "WHERE empleado_id = %s AND estado = 'pendiente'",
            (empleado[0],),
        ).fetchone()
    assert cuenta is not None
    assert cuenta[0] == 2


def test_las_solicitudes_guardan_su_conversacion(migrada: Migrada) -> None:
    conninfo, _, _ = migrada
    with psycopg.connect(conninfo) as conn:
        columna = conn.execute(
            "SELECT data_type, is_nullable FROM information_schema.columns "
            "WHERE table_name = 'solicitudes_vacaciones' AND column_name = 'session_id'"
        ).fetchone()
        indice = conn.execute(
            "SELECT indexdef FROM pg_indexes "
            "WHERE indexname = 'solicitudes_vacaciones_conversacion_idx'"
        ).fetchone()
    assert columna == ("text", "YES")
    assert indice is not None
    assert "(empleado_id, session_id)" in str(indice[0])


def test_vacaciones_por_conversacion_ya_corrida_a_mano(migrada: Migrada) -> None:
    """Con el SQL corrido a mano no hay fila en `schema_migrations`: se repite y se registra."""
    conninfo, _, _ = migrada
    version = "010_vacaciones_por_conversacion"
    with psycopg.connect(conninfo) as conn:
        conn.execute("DELETE FROM schema_migrations WHERE version = %s", (version,))
    assert aplicar_migraciones(conninfo) == [version]
    assert aplicar_migraciones(conninfo) == []


def test_solo_un_acuerdo_pendiente_por_credito(migrada: Migrada) -> None:
    conninfo, _, _ = migrada
    with psycopg.connect(conninfo) as conn:
        credito = _crear_credito(conn, "en_mora")
        insertar = (
            "INSERT INTO acuerdos (credito_id, cuotas_propuestas, valor_cuota, estado) "
            "VALUES (%s, 6, 100000, %s)"
        )
        conn.execute(insertar, (credito, "pendiente"))
        conn.execute(insertar, (credito, "rechazado"))
        with pytest.raises(psycopg.errors.UniqueViolation):
            conn.execute(insertar, (credito, "pendiente"))
