"""Acuerdos de pago de un cliente y gestiones de cobranza.

Como en `tools/cuenta.py`, los acuerdos se filtran por el `cliente_id` de la sesión. Las gestiones
son de la empresa y no pasan por el chat.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal
from typing import Literal, Protocol

from quindara.db.conexion import conectar
from quindara.guardrails.ley_2300 import GestionPrevia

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

    def acuerdos(self, cliente_id: int) -> tuple[Acuerdo, ...]:
        """Acuerdos de todos sus créditos, del más reciente al más antiguo."""
        ...

    def proponer(
        self, cliente_id: int, credito_id: int, cuotas: int, valor_cuota: Decimal
    ) -> int | None:
        """Número del acuerdo, que queda pendiente. `None` si el crédito ya tiene uno pendiente o
        no es del cliente."""
        ...

    def decidir(
        self, acuerdo_id: int, estado: Literal["aprobado", "rechazado"], asesor: str
    ) -> Acuerdo | None:
        """El acuerdo ya decidido; `None` si no estaba pendiente. `LookupError` si no existe."""
        ...


_ACUERDOS = """
SELECT a.id, a.credito_id, a.cuotas_propuestas, a.valor_cuota, a.estado, a.creado_en
FROM acuerdos a
JOIN creditos cr ON cr.id = a.credito_id
WHERE cr.cliente_id = %s
ORDER BY a.id DESC
"""

# El índice único parcial decide: dos propuestas a la vez dejan una sola pendiente.
_PROPONER = """
INSERT INTO acuerdos (credito_id, cuotas_propuestas, valor_cuota)
SELECT id, %s, %s FROM creditos WHERE id = %s AND cliente_id = %s
ON CONFLICT (credito_id) WHERE estado = 'pendiente' DO NOTHING
RETURNING id
"""

# Solo desde pendiente: con dos decisiones a la vez, la segunda no encuentra la fila.
_DECIDIR = """
UPDATE acuerdos SET estado = %s, aprobado_por = %s
WHERE id = %s AND estado = 'pendiente'
RETURNING id, credito_id, cuotas_propuestas, valor_cuota, estado, creado_en
"""


@dataclass(frozen=True, slots=True)
class RepositorioCobranzaPostgres:
    conninfo: str

    def acuerdos(self, cliente_id: int) -> tuple[Acuerdo, ...]:
        with conectar(self.conninfo) as conn:
            filas = conn.execute(_ACUERDOS, (cliente_id,)).fetchall()
        return tuple(Acuerdo(*fila) for fila in filas)

    def proponer(
        self, cliente_id: int, credito_id: int, cuotas: int, valor_cuota: Decimal
    ) -> int | None:
        with conectar(self.conninfo) as conn:
            fila = conn.execute(_PROPONER, (cuotas, valor_cuota, credito_id, cliente_id)).fetchone()
        return None if fila is None else int(fila[0])

    def decidir(
        self, acuerdo_id: int, estado: Literal["aprobado", "rechazado"], asesor: str
    ) -> Acuerdo | None:
        with conectar(self.conninfo) as conn:
            fila = conn.execute(_DECIDIR, (estado, asesor, acuerdo_id)).fetchone()
            if fila is not None:
                return Acuerdo(*fila)
            if conn.execute("SELECT 1 FROM acuerdos WHERE id = %s", (acuerdo_id,)).fetchone():
                return None
        raise LookupError(f"No existe el acuerdo {acuerdo_id}")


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
