"""Datos financieros y laborales de los personajes de la demo.

Su identidad (canal, `persona_id`, nombre) está en `quindara.personajes`. Los días de mora y de
vacaciones se cumplen siempre contra la fecha de referencia del generador (hoy, o
`FECHA_REFERENCIA`).
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from quindara.personajes import CLIENTA_AL_DIA, CLIENTE_MORA_45, CLIENTE_MORA_120

# Regla provisional (decisión abierta, por confirmar con el usuario): un crédito califica para
# acuerdo de pago si su mora es de 1 a 90 días. Con 120 días ya no califica y pasa a un asesor.
DIAS_MORA_MAXIMO_ACUERDO = 90


@dataclass(frozen=True)
class CreditoPersonaje:
    credito_id: int
    cliente_id: int
    producto: str
    monto: int
    tasa_ea: Decimal
    plazo_meses: int
    cuotas_pagadas: int
    dias_mora: int  # 0 = al día


CREDITOS_PERSONAJES: tuple[CreditoPersonaje, ...] = (
    CreditoPersonaje(
        1, CLIENTA_AL_DIA.persona_id, "consumo", 6_500_000, Decimal("0.2350"), 24, 10, 0
    ),
    CreditoPersonaje(
        2, CLIENTA_AL_DIA.persona_id, "libre_inversion", 18_000_000, Decimal("0.2100"), 36, 5, 0
    ),
    CreditoPersonaje(
        3, CLIENTE_MORA_45.persona_id, "libre_inversion", 12_000_000, Decimal("0.2200"), 24, 8, 45
    ),
    CreditoPersonaje(
        4, CLIENTE_MORA_120.persona_id, "consumo", 5_000_000, Decimal("0.2600"), 18, 6, 120
    ),
)

# Datos laborales de la colaboradora personaje.
CARGO_COLABORADORA = "Analista de crédito"
AREA_COLABORADORA = "Riesgo"
MESES_ANTIGUEDAD_COLABORADORA = 38
DIAS_VACACIONES_COLABORADORA = Decimal("12.00")
