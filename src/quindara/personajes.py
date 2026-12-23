"""Personajes de la demo: única fuente de su identidad.

Son las únicas personas que pueden abrir una sesión, cada una en su canal. El generador de datos
(`data/generator/`) los importa de aquí para crear sus filas con el mismo `persona_id`.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Personaje:
    clave: str
    canal: str  # código de `canales_atencion`: "clientes" o "interno"
    persona_id: int  # clientes.id o empleados.id según el canal
    nombre: str
    descripcion: str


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
