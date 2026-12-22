"""Lectura de créditos, cuotas y pagos de un cliente.

Todas las consultas filtran por `cliente_id`, que quien llama saca de la sesión. Un `credito_id`
pedido por el modelo o por la URL nunca llega al SQL: se busca entre los créditos ya filtrados, así
uno ajeno y uno inexistente son indistinguibles.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from itertools import groupby
from typing import Protocol

from quindara.db.conexion import conectar


@dataclass(frozen=True, slots=True)
class Titular:
    nombre: str
    documento_enmascarado: str


@dataclass(frozen=True, slots=True)
class Cuota:
    numero: int
    vence: date
    valor: Decimal
    pagada: bool


@dataclass(frozen=True, slots=True)
class Credito:
    id: int
    producto: str
    monto: Decimal
    tasa_ea: Decimal
    plazo_meses: int
    cuotas: tuple[Cuota, ...]


@dataclass(frozen=True, slots=True)
class Pago:
    credito_id: int
    fecha: date
    valor: Decimal
    canal: str


class RepositorioCuenta(Protocol):
    """Métodos síncronos: se llaman desde un hilo, nunca desde el event loop."""

    def titular(self, cliente_id: int) -> Titular | None: ...

    def creditos(self, cliente_id: int) -> tuple[Credito, ...]:
        """Créditos por id, cada uno con sus cuotas por número."""
        ...

    def pagos(self, cliente_id: int) -> tuple[Pago, ...]:
        """Pagos de todos los créditos, del más reciente al más antiguo."""
        ...


_TITULAR = "SELECT nombre, documento_enmascarado FROM clientes WHERE id = %s"

# Una sola consulta, para que el crédito y sus cuotas salgan de la misma foto de la base.
_CREDITOS = """
SELECT cr.id, cr.producto, cr.monto, cr.tasa_ea, cr.plazo_meses,
       cu.numero, cu.vence, cu.valor, cu.estado = 'pagada'
FROM creditos cr
JOIN cuotas cu ON cu.credito_id = cr.id
WHERE cr.cliente_id = %s
ORDER BY cr.id, cu.numero
"""

_PAGOS = """
SELECT p.credito_id, p.fecha, p.valor, cp.nombre
FROM pagos p
JOIN creditos cr ON cr.id = p.credito_id
JOIN canales_pago cp ON cp.codigo = p.canal
WHERE cr.cliente_id = %s
ORDER BY p.fecha DESC, p.id DESC
"""


@dataclass(frozen=True, slots=True)
class RepositorioCuentaPostgres:
    conninfo: str

    def titular(self, cliente_id: int) -> Titular | None:
        with conectar(self.conninfo) as conn:
            fila = conn.execute(_TITULAR, (cliente_id,)).fetchone()
        return None if fila is None else Titular(*fila)

    def creditos(self, cliente_id: int) -> tuple[Credito, ...]:
        with conectar(self.conninfo) as conn:
            filas = conn.execute(_CREDITOS, (cliente_id,)).fetchall()
        return tuple(
            Credito(id_, producto, monto, tasa_ea, plazo, tuple(Cuota(*f[5:]) for f in grupo))
            for (id_, producto, monto, tasa_ea, plazo), grupo in groupby(filas, lambda f: f[:5])
        )

    def pagos(self, cliente_id: int) -> tuple[Pago, ...]:
        with conectar(self.conninfo) as conn:
            filas = conn.execute(_PAGOS, (cliente_id,)).fetchall()
        return tuple(Pago(*fila) for fila in filas)
