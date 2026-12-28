"""Elección del agente: una llamada corta al modelo, con salida estructurada que se valida aquí.

El formato que se le pide al proveedor es una ayuda, no una garantía: si la respuesta no es una
de las opciones, es un error. Nunca se adivina un agente.
"""

from __future__ import annotations

import json
import re
from collections.abc import Sequence
from dataclasses import dataclass
from importlib.resources import files
from typing import Any

from agent_framework import Message
from pydantic import BaseModel, ValidationError

from quindara.agents.comun import RAZONAMIENTO, AgenteChat
from quindara.guardrails import revisar_salida
from quindara.llm import ClienteChat
from quindara.privacidad import enmascarar_texto
from quindara.sesion import Turno

NOMBRE = "orquestador"
NINGUNO = "ninguno"
MOTIVO_NEUTRO = "Se decidió por el tema del mensaje."
MAX_MOTIVO = 160
MAX_TOKENS_DECISION = 500  # incluye los de razonamiento

_PLANTILLA = files(__package__).joinpath("prompt.md").read_text(encoding="utf-8")
# Una mayúscula dentro de la frase suele ser un nombre propio, que `privacidad` no detecta. Las
# siglas cortas, como PSE, no cuentan.
_NOMBRE_PROPIO = re.compile(r"(?<=[^.:!?] )[A-ZÁÉÍÓÚÑ](?:[a-záéíóúñ]\w*|\w{4,})")
_NOMBRES_DE_LA_CASA = frozenset(
    ["Quindara", "Financiera", "Estado", "Atención", "Cobranza", "Talento", "Humano"]
)


class DecisionInvalida(Exception):
    """El modelo no eligió una de las opciones."""


@dataclass(frozen=True, slots=True)
class Decision:
    elegido: AgenteChat | None  # None: ningún agente atiende ese tema
    motivo: str  # se puede mostrar


class _Respuesta(BaseModel):
    motivo: str | None = None
    agente: str


async def elegir(
    cliente: ClienteChat,
    agentes: Sequence[AgenteChat],
    mensaje: str,
    historial: Sequence[Turno] = (),
) -> Decision:
    """Agente de `agentes` que atiende `mensaje`. `DecisionInvalida` si el modelo no elige uno."""
    instrucciones = crear_prompt(agentes)
    # Un solo JSON y no una conversación: el historial es un dato, y el modelo no lo continúa.
    datos = {
        "conversacion": [{"cliente": t.usuario, "chat": t.respuesta} for t in historial],
        "mensaje": mensaje,
    }
    respuesta = await cliente.get_response(
        [
            Message("system", [instrucciones]),
            Message("user", [json.dumps(datos, ensure_ascii=False)]),
        ],
        options={
            "max_tokens": MAX_TOKENS_DECISION,
            "reasoning_effort": RAZONAMIENTO,
            "response_format": _formato(agentes),
        },
    )
    try:
        leida = _Respuesta.model_validate_json(respuesta.text)
    except ValidationError:
        raise DecisionInvalida from None  # el error original repite el texto del modelo
    motivo = _motivo_publico(leida.motivo or "", instrucciones)
    if leida.agente == NINGUNO:
        return Decision(None, motivo)
    for agente in agentes:
        if agente.nombre == leida.agente:
            return Decision(agente, motivo)
    raise DecisionInvalida


def crear_prompt(agentes: Sequence[AgenteChat]) -> str:
    lineas = "\n".join(f"- `{a.nombre}`: {a.descripcion}" for a in agentes)
    return _PLANTILLA.replace("{agentes}", lineas)


def _formato(agentes: Sequence[AgenteChat]) -> dict[str, Any]:
    """El motivo va primero: el modelo lo escribe antes de elegir."""
    return {
        "type": "json_schema",
        "json_schema": {
            "name": "decision",
            "strict": True,
            "schema": {
                "type": "object",
                "properties": {
                    "motivo": {"type": "string"},
                    "agente": {"type": "string", "enum": [*(a.nombre for a in agentes), NINGUNO]},
                },
                "required": ["motivo", "agente"],
                "additionalProperties": False,
            },
        },
    }


def _motivo_publico(motivo: str, instrucciones: str) -> str:
    """El motivo en una línea, sin datos personales; el texto neutro si no se puede mostrar.

    Con una cifra o un nombre propio se descarta entero: borrarlos dejaría una frase coja.
    """
    texto = enmascarar_texto(" ".join(motivo.split()))
    nombres = set(_NOMBRE_PROPIO.findall(texto)) - _NOMBRES_DE_LA_CASA
    if (
        not texto
        or len(texto) > MAX_MOTIVO
        or re.search(r"\d", texto)
        or nombres
        or not revisar_salida(texto, instrucciones).permitido
    ):
        return MOTIVO_NEUTRO
    return texto
