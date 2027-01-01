"""Qué datos de cada resultado van en el campo `datos` del evento `herramienta`.

Solo los recibe la persona de la sesión, y nunca van en los registros. Se copian campo por campo de
un resultado validado: lo que gane una herramienta no sale en el evento sin escribirlo aquí.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping
from decimal import Decimal

from pydantic import ValidationError

from quindara.agents.talento_humano.reglas import formato_dias
from quindara.agents.talento_humano.tools import Desprendible, SaldoVacaciones, SolicitudCreada


def _saldo(resultado: str) -> dict[str, object]:
    saldo = SaldoVacaciones.model_validate_json(resultado)
    return {
        "tipo": "saldo_vacaciones",
        "disponibles": saldo.dias_disponibles,
        "pendientes": saldo.dias_en_solicitudes_pendientes,
        "puede_pedir": saldo.dias_que_puede_pedir,
        "solicitudes": [{"numero": s.numero, "estado": s.estado} for s in saldo.solicitudes],
    }


def _solicitud(resultado: str) -> dict[str, object]:
    solicitud = SolicitudCreada.model_validate_json(resultado)
    return {
        "tipo": "solicitud_vacaciones",
        "numero": solicitud.numero,
        "desde": solicitud.desde.isoformat(),
        "hasta": solicitud.hasta.isoformat(),
        "dias_habiles": formato_dias(Decimal(solicitud.dias_habiles)),
        "estado": solicitud.estado,
    }


def _desprendible(resultado: str) -> dict[str, object]:
    desprendible = Desprendible.model_validate_json(resultado)
    return {
        "tipo": "desprendible",
        "mes": desprendible.mes,
        "devengado": desprendible.devengado.texto,
        "deducciones": desprendible.deducciones.texto,
        "neto": desprendible.neto.texto,
    }


# Por nombre de herramienta; las que no están no mandan datos.
_LECTORES: Mapping[str, Callable[[str], dict[str, object]]] = {
    "saldo_vacaciones": _saldo,
    "solicitar_vacaciones": _solicitud,
    "desprendible_nomina": _desprendible,
}


def datos_de(nombre: str, resultado: str) -> dict[str, object] | None:
    """`None` si la herramienta no manda datos o no terminó en lo que se pidió."""
    lector = _LECTORES.get(nombre)
    if lector is None:
        return None
    try:
        return lector(resultado)
    except ValidationError:  # no se creó o no se encontró; el error no se registra: trae valores
        return None
