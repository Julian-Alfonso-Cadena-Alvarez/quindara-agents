"""Personajes fijos de la demo.

Sus ids no cambian entre corridas: la página (selector de personaje) y los agentes los usan como
`persona_id` de la sesión. Los días de mora y de vacaciones se cumplen siempre contra la fecha de
referencia del generador (hoy, o `FECHA_REFERENCIA`).
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

# Regla provisional (decisión abierta, por confirmar con el usuario): un crédito califica para
# acuerdo de pago si su mora es de 1 a 90 días. Con 120 días ya no califica y pasa a un asesor.
DIAS_MORA_MAXIMO_ACUERDO = 90


@dataclass(frozen=True)
class Personaje:
    clave: str
    canal: str  # código de `canales_atencion`: "clientes" o "interno"
    persona_id: int  # clientes.id o empleados.id según el canal
    nombre: str
    descripcion: str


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


CLIENTA_AL_DIA = Personaje(
    clave="clienta_al_dia",
    canal="clientes",
    persona_id=1,
    nombre="Mariana Quintero Salazar",
    descripcion="Clienta al día con dos créditos, sin cuotas vencidas.",
)
CLIENTE_MORA_45 = Personaje(
    clave="cliente_mora_45",
    canal="clientes",
    persona_id=2,
    nombre="Andrés Felipe Ocampo Ruiz",
    descripcion="Cliente con 45 días de mora que califica para acuerdo de pago.",
)
CLIENTE_MORA_120 = Personaje(
    clave="cliente_mora_120",
    canal="clientes",
    persona_id=3,
    nombre="Jorge Iván Cárdenas Mejía",
    descripcion="Cliente con 120 días de mora que no califica y se pasa a un asesor.",
)
COLABORADORA_VACACIONES = Personaje(
    clave="colaboradora_vacaciones",
    canal="interno",
    persona_id=1,
    nombre="Laura Patricia Gómez Arango",
    descripcion="Colaboradora con 12 días de vacaciones disponibles.",
)

PERSONAJES: tuple[Personaje, ...] = (
    CLIENTA_AL_DIA,
    CLIENTE_MORA_45,
    CLIENTE_MORA_120,
    COLABORADORA_VACACIONES,
)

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
