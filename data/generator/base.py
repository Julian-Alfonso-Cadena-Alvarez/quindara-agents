"""Escritura de los datos sintéticos en Postgres: vacía las tablas de datos y las repuebla."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from psycopg import sql

from generator import listas
from generator.generacion import COLUMNAS, DatosSinteticos
from generator.personajes import CREDITOS_PERSONAJES
from quindara.db.conexion import Conexion, conectar
from quindara.db.migrate import aplicar_migraciones
from quindara.personajes import PERSONAJES

# Tablas que el generador vacía y repuebla. No toca catálogos, `schema_migrations`, `documentos`
# (T020), `sesiones`, `codigos_acceso` ni `uso_diario`. `solicitudes_vacaciones` se vacía pero no
# se puebla.
TABLAS_DE_DATOS: tuple[str, ...] = (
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
)

# Tablas con id identity: tras insertar ids explícitos, la secuencia sigue desde el máximo.
TABLAS_CON_IDENTITY: tuple[str, ...] = (
    "clientes",
    "creditos",
    "pagos",
    "acuerdos",
    "gestiones",
    "pqrs",
    "empleados",
    "solicitudes_vacaciones",
)

# Códigos de catálogo que usa el generador; deben existir y estar activos.
CODIGOS_USADOS: dict[str, tuple[str, ...]] = {
    "canales_contacto": listas.CANALES_CONTACTO,
    "canales_pago": listas.CANALES_PAGO,
    "estados_credito": ("al_dia", "en_mora", "cancelado"),
    "estados_cuota": ("pendiente", "pagada", "vencida"),
    "estados_acuerdo": ("pendiente", "aprobado", "rechazado"),
    "estados_pqrs": listas.ESTADOS_PQRS,
}


def _verificar_catalogos(conn: Conexion) -> None:
    for tabla, codigos in CODIGOS_USADOS.items():
        filas = conn.execute(
            sql.SQL("SELECT codigo FROM {} WHERE activo").format(sql.Identifier(tabla))
        ).fetchall()
        activos = {str(fila[0]) for fila in filas}
        faltan = sorted(set(codigos) - activos)
        if faltan:
            raise RuntimeError(f"Códigos inactivos o inexistentes en {tabla}: {faltan}")


def poblar(conninfo: str, datos: DatosSinteticos) -> None:
    """Aplica migraciones pendientes, vacía las tablas de datos y las repuebla (una transacción)."""
    aplicar_migraciones(conninfo)
    with conectar(conninfo) as conn, conn.transaction():
        _verificar_catalogos(conn)
        conn.execute(
            sql.SQL("TRUNCATE {} RESTART IDENTITY CASCADE").format(
                sql.SQL(", ").join(sql.Identifier(t) for t in TABLAS_DE_DATOS)
            )
        )
        with conn.cursor() as cur:
            for tabla, filas in datos.tablas().items():
                if not filas:
                    continue
                columnas = COLUMNAS[tabla]
                copia = sql.SQL("COPY {} ({}) FROM STDIN").format(
                    sql.Identifier(tabla),
                    sql.SQL(", ").join(sql.Identifier(c) for c in columnas),
                )
                with cur.copy(copia) as copy:
                    for fila in filas:
                        copy.write_row(fila)
        for tabla in TABLAS_CON_IDENTITY:
            conn.execute(
                sql.SQL(
                    "SELECT setval(pg_get_serial_sequence({t}, 'id'), "
                    "coalesce((SELECT max(id) FROM {i}), 0) + 1, false)"
                ).format(t=sql.Literal(tabla), i=sql.Identifier(tabla))
            )


def contar_filas(conninfo: str) -> dict[str, int]:
    """Filas por tabla de datos."""
    conteos: dict[str, int] = {}
    with conectar(conninfo) as conn:
        for tabla in TABLAS_DE_DATOS:
            fila = conn.execute(
                sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(tabla))
            ).fetchone()
            conteos[tabla] = int(fila[0]) if fila else 0
    return conteos


_MORA_POR_CLIENTE = """
SELECT cr.cliente_id,
       coalesce(max(%(fecha)s::date - cu.vence) FILTER (WHERE cu.estado = 'vencida'), 0)
FROM creditos cr
JOIN cuotas cu ON cu.credito_id = cr.id
WHERE cr.cliente_id = ANY(%(clientes)s)
GROUP BY cr.cliente_id
"""


def mora_de_personajes(conninfo: str, fecha_referencia: date) -> dict[int, int]:
    """Días de mora por cliente personaje, calculados en SQL contra la fecha de referencia."""
    clientes = sorted({credito.cliente_id for credito in CREDITOS_PERSONAJES})
    with conectar(conninfo) as conn:
        filas = conn.execute(
            _MORA_POR_CLIENTE, {"fecha": fecha_referencia, "clientes": clientes}
        ).fetchall()
    return {int(cliente): int(dias) for cliente, dias in filas}


def vacaciones_de_personajes(conninfo: str) -> dict[int, Decimal]:
    """Días de vacaciones disponibles de los personajes del canal interno."""
    ids = [p.persona_id for p in PERSONAJES if p.canal == "interno"]
    with conectar(conninfo) as conn:
        filas = conn.execute(
            "SELECT empleado_id, dias_disponibles FROM vacaciones WHERE empleado_id = ANY(%s)",
            (ids,),
        ).fetchall()
    return {int(empleado): Decimal(dias) for empleado, dias in filas}
