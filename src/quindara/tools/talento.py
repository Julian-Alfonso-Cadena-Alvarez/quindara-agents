"""Vacaciones, nómina y reglamento de una colaboradora.

Todas las consultas filtran por `empleado_id`, que quien llama saca de la sesión.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import LiteralString, Protocol

from quindara.db.conexion import Conexion, conectar
from quindara.llm.embeddings import Vector
from quindara.tools.politicas import SeccionHallada, buscar_secciones


@dataclass(frozen=True, slots=True)
class Solicitud:
    id: int
    desde: date
    hasta: date
    dias: Decimal
    estado: str  # código del catálogo
    nombre_estado: str


@dataclass(frozen=True, slots=True)
class Vacaciones:
    dias_disponibles: Decimal
    solicitudes: tuple[Solicitud, ...]


@dataclass(frozen=True, slots=True)
class MesNomina:
    mes: date  # primer día del mes
    devengado: Decimal
    deducciones: Decimal


class RepositorioTalento(Protocol):
    """Métodos síncronos: se llaman desde un hilo, nunca desde el event loop."""

    def buscar(self, canal: str, vector: Vector, limite: int) -> tuple[SeccionHallada, ...]: ...

    def vacaciones(self, empleado_id: int) -> Vacaciones:
        """Saldo y todas las solicitudes, de la más reciente a la más antigua."""
        ...

    def crear_solicitud(
        self,
        empleado_id: int,
        desde: date,
        hasta: date,
        dias: int,
        validar: Callable[[Vacaciones], None],
    ) -> int:
        """Número de la solicitud, que queda pendiente. Si `validar` falla, no se crea."""
        ...

    def nomina(self, empleado_id: int) -> tuple[MesNomina, ...]:
        """Los meses liquidados, del más reciente al más antiguo."""
        ...


_SALDO = "SELECT dias_disponibles FROM vacaciones WHERE empleado_id = %s"

_SOLICITUDES = """
SELECT s.id, s.desde, s.hasta, s.dias, s.estado, e.nombre
FROM solicitudes_vacaciones s
JOIN estados_solicitud_vacaciones e ON e.codigo = s.estado
WHERE s.empleado_id = %s
ORDER BY s.id DESC
"""

_CREAR = """
INSERT INTO solicitudes_vacaciones (empleado_id, desde, hasta, dias)
VALUES (%s, %s, %s, %s) RETURNING id
"""

_NOMINA = """
SELECT mes, devengado, deducciones FROM nomina WHERE empleado_id = %s ORDER BY mes DESC
"""


@dataclass(frozen=True, slots=True)
class RepositorioTalentoPostgres:
    conninfo: str

    def buscar(self, canal: str, vector: Vector, limite: int) -> tuple[SeccionHallada, ...]:
        return buscar_secciones(self.conninfo, canal, vector, limite)

    def vacaciones(self, empleado_id: int) -> Vacaciones:
        with conectar(self.conninfo) as conn:
            return _leer_vacaciones(conn, empleado_id, _SALDO)

    def crear_solicitud(
        self,
        empleado_id: int,
        desde: date,
        hasta: date,
        dias: int,
        validar: Callable[[Vacaciones], None],
    ) -> int:
        with conectar(self.conninfo) as conn, conn.transaction():
            # Con la fila del saldo bloqueada, dos solicitudes a la vez no piden los mismos días.
            validar(_leer_vacaciones(conn, empleado_id, f"{_SALDO} FOR UPDATE"))
            fila = conn.execute(_CREAR, (empleado_id, desde, hasta, dias)).fetchone()
        assert fila is not None  # RETURNING de un INSERT siempre trae la fila
        return int(fila[0])

    def nomina(self, empleado_id: int) -> tuple[MesNomina, ...]:
        with conectar(self.conninfo) as conn:
            filas = conn.execute(_NOMINA, (empleado_id,)).fetchall()
        return tuple(MesNomina(*fila) for fila in filas)


def _leer_vacaciones(conn: Conexion, empleado_id: int, saldo: LiteralString) -> Vacaciones:
    fila = conn.execute(saldo, (empleado_id,)).fetchone()
    if fila is None:
        raise LookupError("No hay saldo de vacaciones para esa persona")
    solicitudes = conn.execute(_SOLICITUDES, (empleado_id,)).fetchall()
    return Vacaciones(fila[0], tuple(Solicitud(*s) for s in solicitudes))
