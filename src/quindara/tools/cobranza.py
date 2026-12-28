"""Acuerdos de pago de un cliente.

Como en `tools/cuenta.py`, todo se filtra por el `cliente_id` de la sesión.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Literal, Protocol

from quindara.db.conexion import conectar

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
