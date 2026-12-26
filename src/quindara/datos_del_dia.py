"""Renueva los datos sintéticos de la demo pública en el primer uso de cada día.

Los días de mora se cuentan contra hoy: sin esto, quien tiene 120 pasaría a 121 al día siguiente. De
paso se borra lo que escribieron los visitantes. Los códigos y los topes se conservan.

Solo corre con `DATOS_DEL_DIA=on`. En local los datos los renueva `make seed`.
"""

from __future__ import annotations

import logging
from time import perf_counter

from quindara.config import fecha_referencia_desde_entorno, leer_entorno
from quindara.db.conexion import Conexion, conectar

_CANDADO = 2_026_008  # número propio de esta tarea para `pg_advisory_lock`

_log = logging.getLogger(__name__)


def renovar_si_cambio_el_dia(conninfo: str) -> bool:
    """Devuelve si los renovó. Las peticiones simultáneas esperan a la primera."""
    if leer_entorno().get("DATOS_DEL_DIA", "").strip().lower() != "on":
        return False
    fecha = fecha_referencia_desde_entorno()
    # El candado es de la conexión: necesita la dirección directa de la base, no la de un pool.
    with conectar(conninfo, autocommit=True) as conn:
        if _fecha_actual(conn) == fecha:
            return False
        conn.execute("SELECT pg_advisory_lock(%s)", (_CANDADO,))
        if _fecha_actual(conn) == fecha:
            return False
        inicio = perf_counter()
        # Está en `data/`, fuera del paquete, y solo hace falta aquí.
        from generator.base import poblar
        from generator.generacion import generar

        poblar(conninfo, generar(fecha))
        with conn.transaction():
            conn.execute("TRUNCATE sesiones, uso_conversaciones")
            conn.execute(
                "INSERT INTO datos_del_dia (fecha) VALUES (%s) "
                "ON CONFLICT (unica) DO UPDATE SET fecha = EXCLUDED.fecha",
                (fecha,),
            )
        _log.info("datos renovados duracion_ms=%d", (perf_counter() - inicio) * 1000)
    return True


def _fecha_actual(conn: Conexion) -> object:
    fila = conn.execute("SELECT fecha FROM datos_del_dia").fetchone()
    return fila[0] if fila else None
