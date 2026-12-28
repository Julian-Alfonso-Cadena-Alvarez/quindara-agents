"""Ley 2300 de 2023: cuándo y por dónde Quindara puede contactar a un cliente para cobrarle.

Aplica a los contactos que inicia la empresa, no a un chat que inicia el cliente. Las reglas son las
de `data/docs/clientes/04-mora-y-acuerdos.md` y las de la constitución. Protegen a la persona: se
cuentan las gestiones de todos sus créditos.
"""

from __future__ import annotations

from collections.abc import Collection, Iterable
from dataclasses import dataclass
from datetime import datetime, time, timedelta
from typing import Literal

from quindara.config import ZONA
from quindara.festivos import es_festivo

type MotivoRechazo = Literal[
    "canal_no_autorizado",
    "domingo_o_festivo",
    "fuera_de_horario",
    "ya_contactado_hoy",
    "otro_canal_esta_semana",
]

# Desde la primera hora, incluida, hasta la segunda, sin incluirla.
_LUNES_A_VIERNES = (time(7), time(19))
_SABADO = (time(8), time(15))
_DIA_SABADO, _DIA_DOMINGO = 5, 6

# Los únicos resultados en los que no se habló con nadie. Cualquier otro cuenta como contacto
# directo, también los que no se conozcan: ante la duda, no se vuelve a contactar.
RESULTADOS_SIN_CONTACTO = frozenset(["Sin respuesta", "Número no contesta"])


@dataclass(frozen=True, slots=True)
class GestionPrevia:
    canal: str
    fecha_hora: datetime
    resultado: str


def motivo_de_rechazo(
    canal: str,
    momento: datetime,
    autorizados: Collection[str],
    previas: Iterable[GestionPrevia],
) -> MotivoRechazo | None:
    """Por qué no se puede contactar en ese momento por ese canal; `None` si se puede.

    `previas`: las gestiones del cliente, al menos las de esa semana. La semana va de lunes a
    domingo. Falla si `momento` no tiene zona horaria o es de un año sin festivos cargados.
    """
    if momento.tzinfo is None:
        raise ValueError("momento debe tener zona horaria")
    local = momento.astimezone(ZONA)
    dia = local.date()
    if canal not in autorizados:
        return "canal_no_autorizado"
    if dia.weekday() == _DIA_DOMINGO or es_festivo(dia):
        return "domingo_o_festivo"
    desde, hasta = _SABADO if dia.weekday() == _DIA_SABADO else _LUNES_A_VIERNES
    if not desde <= local.time() < hasta:
        return "fuera_de_horario"

    lunes = dia - timedelta(days=dia.weekday())
    de_la_semana = [
        (g, fecha)
        for g in previas
        if lunes <= (fecha := g.fecha_hora.astimezone(ZONA).date()) <= lunes + timedelta(days=6)
    ]
    # Una gestión al día, con o sin respuesta: es el tope de la constitución.
    if any(fecha == dia for _, fecha in de_la_semana):
        return "ya_contactado_hoy"
    if any(
        g.canal != canal and g.resultado not in RESULTADOS_SIN_CONTACTO for g, _ in de_la_semana
    ):
        return "otro_canal_esta_semana"
    return None
