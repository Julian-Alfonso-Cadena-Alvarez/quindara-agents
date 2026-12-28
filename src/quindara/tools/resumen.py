"""Resumen corto de cada herramienta para el campo `resultado_resumido` del evento `herramienta`.

Toda herramienta devuelve un modelo que hereda de `ResultadoHerramienta` y se declara con
`result_parser=a_json`. Quien arma los eventos llama `resumen_de_resultado` con el contenido
`function_result` del flujo del agente.
"""

from __future__ import annotations

import json

from agent_framework import Content
from pydantic import BaseModel, Field, ValidationError

SIN_RESULTADO = "La herramienta no devolvió un resultado"


class ResultadoHerramienta(BaseModel):
    resumen: str = Field(max_length=100)  # sin nombres, documentos ni cifras de dinero


class PendienteDeAprobacion(BaseModel):
    """Lo que una persona debe aprobar o rechazar."""

    tipo: str
    id: int


class ResultadoPendiente(ResultadoHerramienta):
    """De una herramienta que deja algo pendiente: `/chat` lo avisa con `pendiente_aprobacion`."""

    pendiente_aprobacion: PendienteDeAprobacion


def a_json(resultado: ResultadoHerramienta) -> str:
    """JSON que recibe el modelo: tildes legibles, `Decimal` como texto exacto y fechas ISO."""
    return resultado.model_dump_json()


def resumen_de_resultado(contenido: Content) -> str:
    """`resumen` del resultado; un texto fijo si la herramienta falló (nunca el error)."""
    if contenido.exception is not None:
        return SIN_RESULTADO
    try:
        resumen = json.loads(str(contenido.result))["resumen"]
    except (ValueError, KeyError, TypeError):
        return SIN_RESULTADO
    return resumen if isinstance(resumen, str) else SIN_RESULTADO


def pendiente_de_resultado(contenido: Content) -> PendienteDeAprobacion | None:
    """Lo que quedó pendiente con esa llamada, si dejó algo."""
    if contenido.exception is not None:
        return None
    try:
        return ResultadoPendiente.model_validate_json(str(contenido.result)).pendiente_aprobacion
    except ValidationError:  # la mayoría de las herramientas no dejan nada pendiente
        return None
