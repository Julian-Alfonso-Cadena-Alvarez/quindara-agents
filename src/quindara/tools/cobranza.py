"""Acuerdos de pago de un cliente y gestiones de cobranza.

Como en `tools/cuenta.py`, los acuerdos se filtran por el `cliente_id` de la sesión. En la demo
varias personas conversan a la vez como el mismo cliente, así que cada acuerdo es además de la
conversación que lo pidió. Las gestiones son de la empresa y no pasan por el chat.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal
from typing import Literal, Protocol

from quindara.db.conexion import Conexion, conectar
from quindara.guardrails.ley_2300 import GestionPrevia
from quindara.sesion import Sesion

type EstadoAcuerdo = Literal["pendiente", "aprobado", "rechazado"]


@dataclass(frozen=True, slots=True)
class Acuerdo:
    id: int
    credito_id: int
    cuotas: int
    valor_cuota: Decimal
    estado: EstadoAcuerdo
    creado_en: datetime


class RepositorioCobranza(Protocol):
    """Métodos síncronos: se llaman desde un hilo, nunca desde el event loop."""

    def acuerdos(self, sesion: Sesion) -> tuple[Acuerdo, ...]:
        """Los de esta conversación y los del historial del cliente, del más reciente al más
        antiguo."""
        ...

    def proponer(
        self, sesion: Sesion, credito_id: int, cuotas: int, valor_cuota: Decimal
    ) -> int | None:
        """Número del acuerdo, que queda pendiente. `None` si el crédito ya tiene uno pendiente o
        aprobado en esta conversación, o no es del cliente."""
        ...

    def pedido(self, sesion: Sesion, acuerdo_id: int) -> Acuerdo:
        """Un acuerdo que se pidió en esta conversación. `LookupError` si no es de ella."""
        ...

    def decidir(
        self, sesion: Sesion, acuerdo_id: int, estado: Literal["aprobado", "rechazado"], asesor: str
    ) -> Acuerdo | None:
        """El acuerdo ya decidido; `None` si no estaba pendiente. `LookupError` si no se pidió en
        esta conversación."""
        ...


_ACUERDOS = """
SELECT a.id, a.credito_id, a.cuotas_propuestas, a.valor_cuota, a.estado, a.creado_en
FROM acuerdos a
JOIN creditos cr ON cr.id = a.credito_id
WHERE cr.cliente_id = %s AND (a.session_id = %s OR a.session_id IS NULL)
ORDER BY a.id DESC
"""

_PEDIDO = """
SELECT a.id, a.credito_id, a.cuotas_propuestas, a.valor_cuota, a.estado, a.creado_en
FROM acuerdos a
JOIN creditos cr ON cr.id = a.credito_id
WHERE a.id = %s AND a.session_id = %s AND cr.cliente_id = %s
"""

# El índice único parcial decide: dos propuestas a la vez dejan una sola pendiente.
_PROPONER = """
INSERT INTO acuerdos (credito_id, cuotas_propuestas, valor_cuota, session_id)
SELECT cr.id, %s, %s, %s FROM creditos cr
WHERE cr.id = %s AND cr.cliente_id = %s AND NOT EXISTS (
    SELECT 1 FROM acuerdos a
    WHERE a.credito_id = cr.id AND a.estado = 'aprobado'
    AND (a.session_id = %s OR a.session_id IS NULL)
)
ON CONFLICT (credito_id, session_id) WHERE estado = 'pendiente' DO NOTHING
RETURNING id
"""

# Solo desde pendiente: con dos decisiones a la vez, la segunda no encuentra la fila.
_DECIDIR = """
UPDATE acuerdos SET estado = %s, aprobado_por = %s
WHERE id = %s AND session_id = %s AND estado = 'pendiente'
RETURNING id, credito_id, cuotas_propuestas, valor_cuota, estado, creado_en
"""


@dataclass(frozen=True, slots=True)
class RepositorioCobranzaPostgres:
    conninfo: str

    def acuerdos(self, sesion: Sesion) -> tuple[Acuerdo, ...]:
        with conectar(self.conninfo) as conn:
            filas = conn.execute(_ACUERDOS, (sesion.persona_id, sesion.session_id)).fetchall()
        return tuple(Acuerdo(*fila) for fila in filas)

    def proponer(
        self, sesion: Sesion, credito_id: int, cuotas: int, valor_cuota: Decimal
    ) -> int | None:
        conversacion = sesion.session_id
        datos = (cuotas, valor_cuota, conversacion, credito_id, sesion.persona_id, conversacion)
        with conectar(self.conninfo) as conn:
            fila = conn.execute(_PROPONER, datos).fetchone()
        return None if fila is None else int(fila[0])

    def pedido(self, sesion: Sesion, acuerdo_id: int) -> Acuerdo:
        with conectar(self.conninfo) as conn:
            return _pedido(conn, sesion, acuerdo_id)

    def decidir(
        self, sesion: Sesion, acuerdo_id: int, estado: Literal["aprobado", "rechazado"], asesor: str
    ) -> Acuerdo | None:
        with conectar(self.conninfo) as conn:
            _pedido(conn, sesion, acuerdo_id)
            fila = conn.execute(
                _DECIDIR, (estado, asesor, acuerdo_id, sesion.session_id)
            ).fetchone()
        return None if fila is None else Acuerdo(*fila)


def _pedido(conn: Conexion, sesion: Sesion, acuerdo_id: int) -> Acuerdo:
    fila = conn.execute(_PEDIDO, (acuerdo_id, sesion.session_id, sesion.persona_id)).fetchone()
    if fila is None:
        raise LookupError("Esta conversación no pidió ese acuerdo")
    return Acuerdo(*fila)


# --- Gestiones ---


@dataclass(frozen=True, slots=True)
class ContactosDelCliente:
    autorizados: frozenset[str]
    previas: tuple[GestionPrevia, ...]  # las de la última semana, de todos sus créditos


class RepositorioGestiones(Protocol):
    def registrar_gestion(
        self,
        credito_id: int,
        canal: str,
        resultado: str,
        reloj: Callable[[], datetime],
        revisar: Callable[[ContactosDelCliente, datetime], None],
    ) -> int:
        """Número de la gestión. Solo la guarda si `revisar` no lanza un error, y nadie más puede
        registrar otra del mismo cliente en medio. `LookupError` si el crédito no existe."""
        ...


# Bloquea al cliente: dos gestiones a la vez, aunque sean de créditos distintos, van en orden.
_CLIENTE = """
SELECT cl.id FROM clientes cl
JOIN creditos cr ON cr.cliente_id = cl.id
WHERE cr.id = %s
FOR UPDATE OF cl
"""

_AUTORIZADOS = """
SELECT cc.canal FROM clientes_canales cc
JOIN canales_contacto c ON c.codigo = cc.canal
WHERE cc.cliente_id = %s AND c.activo
"""

_PREVIAS = """
SELECT g.canal, g.fecha_hora, g.resultado
FROM gestiones g
JOIN creditos cr ON cr.id = g.credito_id
WHERE cr.cliente_id = %s AND g.fecha_hora >= %s
"""

_REGISTRAR = """
INSERT INTO gestiones (credito_id, canal, fecha_hora, resultado) VALUES (%s, %s, %s, %s)
RETURNING id
"""


@dataclass(frozen=True, slots=True)
class RepositorioGestionesPostgres:
    conninfo: str

    def registrar_gestion(
        self,
        credito_id: int,
        canal: str,
        resultado: str,
        reloj: Callable[[], datetime],
        revisar: Callable[[ContactosDelCliente, datetime], None],
    ) -> int:
        with conectar(self.conninfo) as conn, conn.transaction():
            cliente = conn.execute(_CLIENTE, (credito_id,)).fetchone()
            if cliente is None:
                raise LookupError(f"No existe el crédito {credito_id}")
            momento = reloj()  # con el cliente ya bloqueado: la espera cuenta
            autorizados = conn.execute(_AUTORIZADOS, cliente).fetchall()
            previas = conn.execute(_PREVIAS, (cliente[0], momento - timedelta(days=8))).fetchall()
            contactos = ContactosDelCliente(
                frozenset(fila[0] for fila in autorizados),
                tuple(GestionPrevia(*fila) for fila in previas),
            )
            revisar(contactos, momento)
            fila = conn.execute(_REGISTRAR, (credito_id, canal, momento, resultado)).fetchone()
        assert fila is not None
        return int(fila[0])
