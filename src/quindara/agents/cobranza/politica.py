"""Quién puede pedir un acuerdo de pago y cuánto queda cada cuota.

Son las reglas de `data/docs/clientes/04-mora-y-acuerdos.md`. Una prueba compara estos números con
los del documento.
"""

from __future__ import annotations

from collections.abc import Collection
from decimal import ROUND_CEILING, Decimal
from typing import Literal

from quindara.tools.cobranza import EstadoAcuerdo

DIAS_MORA_MAXIMO = 90
CUOTAS_MINIMO = 3
CUOTAS_MAXIMO = 12
OPCIONES_DE_CUOTAS = range(CUOTAS_MINIMO, CUOTAS_MAXIMO + 1)

type Impedimento = Literal[
    "sin_mora", "mora_mayor", "acuerdo_aprobado", "acuerdo_pendiente", "cuotas"
]

EXPLICACION: dict[Impedimento, str] = {
    "sin_mora": "Ese crédito no tiene cuotas vencidas. El acuerdo de pago es para lo vencido.",
    "mora_mayor": f"Con más de {DIAS_MORA_MAXIMO} días de mora no aplica el acuerdo de pago. El "
    "caso pasa a un asesor, que lo revisa con el cliente.",
    "acuerdo_aprobado": "Ese crédito ya tiene un acuerdo aprobado. No se puede pedir otro.",
    "acuerdo_pendiente": "Ese crédito ya tiene un acuerdo pendiente de aprobación. No se puede "
    "pedir otro hasta que un asesor lo apruebe o lo rechace.",
    "cuotas": f"El valor vencido se divide en {CUOTAS_MINIMO} a {CUOTAS_MAXIMO} cuotas mensuales.",
}


def impedimento(dias_mora: int, acuerdos: Collection[EstadoAcuerdo] = ()) -> Impedimento | None:
    """Por qué el crédito no puede tener un acuerdo nuevo; `None` si puede. Los rechazados no
    cuentan."""
    if dias_mora < 1:
        return "sin_mora"
    if dias_mora > DIAS_MORA_MAXIMO:
        return "mora_mayor"
    if "aprobado" in acuerdos:
        return "acuerdo_aprobado"
    return "acuerdo_pendiente" if "pendiente" in acuerdos else None


def valor_cuota(valor_vencido: Decimal, cuotas: int) -> Decimal:
    """Cuotas iguales y sin intereses, al peso de arriba, como las que crea el generador."""
    if cuotas not in OPCIONES_DE_CUOTAS:
        raise ValueError(EXPLICACION["cuotas"])
    peso = (valor_vencido / cuotas).quantize(Decimal(1), ROUND_CEILING)
    return peso.quantize(Decimal("0.01"))
