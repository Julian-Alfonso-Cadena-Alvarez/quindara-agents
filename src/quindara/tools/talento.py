"""Vacaciones, nómina y reglamento de una colaboradora.

Todas las consultas filtran por `empleado_id`, que quien llama saca de la sesión. En la demo varias
personas conversan a la vez como la misma colaboradora, así que cada solicitud es además de la
conversación que la pidió, y el saldo se calcula por conversación.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Literal, Protocol

from quindara.db.conexion import Conexion, conectar
from quindara.llm.embeddings import Vector
from quindara.sesion import Sesion
from quindara.tools.politicas import SeccionHallada, buscar_secciones

type EstadoSolicitud = Literal["pendiente", "aprobada", "rechazada"]


@dataclass(frozen=True, slots=True)
class Solicitud:
    id: int
    desde: date
    hasta: date
    dias: Decimal
    estado: EstadoSolicitud  # código del catálogo
    nombre_estado: str


@dataclass(frozen=True, slots=True)
class Vacaciones:
    dias_disponibles: Decimal  # los de la base menos los aprobados en esta conversación
    solicitudes: tuple[Solicitud, ...]  # las de esta conversación y las que no son de ninguna
    dias_aprobados: Decimal = Decimal(0)  # solo los de esta conversación


@dataclass(frozen=True, slots=True)
class Colaborador:
    cargo: str
    dias_disponibles: Decimal  # los de la base


@dataclass(frozen=True, slots=True)
class MesNomina:
    mes: date  # primer día del mes
    devengado: Decimal
    deducciones: Decimal


class RepositorioTalento(Protocol):
    """Métodos síncronos: se llaman desde un hilo, nunca desde el event loop."""

    def buscar(self, canal: str, vector: Vector, limite: int) -> tuple[SeccionHallada, ...]: ...

    def vacaciones(self, sesion: Sesion) -> Vacaciones:
        """Saldo y solicitudes de esta conversación, de la más reciente a la más antigua."""
        ...

    def crear_solicitud(
        self,
        sesion: Sesion,
        desde: date,
        hasta: date,
        dias: int,
        validar: Callable[[Vacaciones], None],
    ) -> int:
        """Número de la solicitud, que queda pendiente. Si `validar` falla, no se crea."""
        ...

    def solicitud(self, sesion: Sesion, solicitud_id: int) -> tuple[Solicitud, Vacaciones]:
        """Una solicitud que se pidió en esta conversación. `LookupError` si no es de ella."""
        ...

    def decidir(
        self,
        sesion: Sesion,
        solicitud_id: int,
        estado: Literal["aprobada", "rechazada"],
        quien: str,
    ) -> tuple[Solicitud, Vacaciones] | None:
        """La solicitud ya decidida; `None` si no estaba pendiente. `LookupError` si no se pidió en
        esta conversación."""
        ...

    def colaborador(self, empleado_id: int) -> Colaborador:
        """`LookupError` si no existe."""
        ...

    def nomina(self, empleado_id: int) -> tuple[MesNomina, ...]:
        """Los meses liquidados, del más reciente al más antiguo."""
        ...


_SALDO = "SELECT dias_disponibles FROM vacaciones WHERE empleado_id = %s"

# Crear y decidir bloquean primero la fila del saldo: dos a la vez no gastan los mismos días.
# Pasa por `empleados` porque la renovación diaria bloquea empleados, vacaciones y solicitudes, en
# ese orden. Aquí todo sigue el mismo orden: si no, se bloquearían entre sí.
_BLOQUEAR_SALDO = """
SELECT 1 FROM empleados e JOIN vacaciones v ON v.empleado_id = e.id WHERE e.id = %s FOR UPDATE OF v
"""

# La última columna dice si es de esta conversación: solo esas descuentan al aprobarse.
_SOLICITUDES = """
SELECT s.id, s.desde, s.hasta, s.dias, s.estado, e.nombre, s.session_id IS NOT NULL
FROM solicitudes_vacaciones s
JOIN estados_solicitud_vacaciones e ON e.codigo = s.estado
WHERE s.empleado_id = %s AND (s.session_id = %s OR s.session_id IS NULL)
ORDER BY s.id DESC
"""

_PEDIDA = """
SELECT 1 FROM solicitudes_vacaciones WHERE id = %s AND empleado_id = %s AND session_id = %s
"""

_CREAR = """
INSERT INTO solicitudes_vacaciones (empleado_id, desde, hasta, dias, session_id)
VALUES (%s, %s, %s, %s, %s) RETURNING id
"""

# Solo desde pendiente: con dos decisiones a la vez, la segunda no encuentra la fila.
_DECIDIR = """
UPDATE solicitudes_vacaciones SET estado = %s, aprobada_por = %s
WHERE id = %s AND empleado_id = %s AND session_id = %s AND estado = 'pendiente'
"""

_COLABORADOR = """
SELECT e.cargo, v.dias_disponibles
FROM empleados e
JOIN vacaciones v ON v.empleado_id = e.id
WHERE e.id = %s
"""

_NOMINA = """
SELECT mes, devengado, deducciones FROM nomina WHERE empleado_id = %s ORDER BY mes DESC
"""


@dataclass(frozen=True, slots=True)
class RepositorioTalentoPostgres:
    conninfo: str

    def buscar(self, canal: str, vector: Vector, limite: int) -> tuple[SeccionHallada, ...]:
        return buscar_secciones(self.conninfo, canal, vector, limite)

    def vacaciones(self, sesion: Sesion) -> Vacaciones:
        with conectar(self.conninfo) as conn:
            return _leer_vacaciones(conn, sesion)

    def crear_solicitud(
        self,
        sesion: Sesion,
        desde: date,
        hasta: date,
        dias: int,
        validar: Callable[[Vacaciones], None],
    ) -> int:
        datos = (sesion.persona_id, desde, hasta, dias, sesion.session_id)
        with conectar(self.conninfo) as conn, conn.transaction():
            conn.execute(_BLOQUEAR_SALDO, (sesion.persona_id,))
            validar(_leer_vacaciones(conn, sesion))
            fila = conn.execute(_CREAR, datos).fetchone()
        assert fila is not None  # RETURNING de un INSERT siempre trae la fila
        return int(fila[0])

    def solicitud(self, sesion: Sesion, solicitud_id: int) -> tuple[Solicitud, Vacaciones]:
        with conectar(self.conninfo) as conn:
            # El saldo va antes que la solicitud: es el orden de la renovación diaria.
            conn.execute(_SALDO, (sesion.persona_id,))
            _exigir_pedida(conn, sesion, solicitud_id)
            return _con_saldo(conn, sesion, solicitud_id)

    def decidir(
        self,
        sesion: Sesion,
        solicitud_id: int,
        estado: Literal["aprobada", "rechazada"],
        quien: str,
    ) -> tuple[Solicitud, Vacaciones] | None:
        datos = (estado, quien, solicitud_id, sesion.persona_id, sesion.session_id)
        with conectar(self.conninfo) as conn, conn.transaction():
            conn.execute(_BLOQUEAR_SALDO, (sesion.persona_id,))
            _exigir_pedida(conn, sesion, solicitud_id)
            if conn.execute(_DECIDIR, datos).rowcount == 0:
                return None
            return _con_saldo(conn, sesion, solicitud_id)

    def colaborador(self, empleado_id: int) -> Colaborador:
        with conectar(self.conninfo) as conn:
            fila = conn.execute(_COLABORADOR, (empleado_id,)).fetchone()
        if fila is None:
            raise LookupError("No existe esa persona")
        return Colaborador(*fila)

    def nomina(self, empleado_id: int) -> tuple[MesNomina, ...]:
        with conectar(self.conninfo) as conn:
            filas = conn.execute(_NOMINA, (empleado_id,)).fetchall()
        return tuple(MesNomina(*fila) for fila in filas)


def _leer_vacaciones(conn: Conexion, sesion: Sesion) -> Vacaciones:
    fila = conn.execute(_SALDO, (sesion.persona_id,)).fetchone()
    if fila is None:
        raise LookupError("No hay saldo de vacaciones para esa persona")
    filas = conn.execute(_SOLICITUDES, (sesion.persona_id, sesion.session_id)).fetchall()
    aprobados = sum(
        (dias for _, _, _, dias, estado, _, propia in filas if propia and estado == "aprobada"),
        Decimal(0),
    )
    solicitudes = tuple(Solicitud(*columnas) for *columnas, _ in filas)
    return Vacaciones(fila[0] - aprobados, solicitudes, aprobados)


def _exigir_pedida(conn: Conexion, sesion: Sesion, solicitud_id: int) -> None:
    datos = (solicitud_id, sesion.persona_id, sesion.session_id)
    if conn.execute(_PEDIDA, datos).fetchone() is None:
        raise LookupError("Esta conversación no pidió esa solicitud")


def _con_saldo(conn: Conexion, sesion: Sesion, solicitud_id: int) -> tuple[Solicitud, Vacaciones]:
    vacaciones = _leer_vacaciones(conn, sesion)
    for solicitud in vacaciones.solicitudes:
        if solicitud.id == solicitud_id:
            return solicitud, vacaciones
    # Por si acaso: quien llama ya comprobó que existe y los candados impiden que se borre.
    raise LookupError("Esa solicitud ya no existe")
