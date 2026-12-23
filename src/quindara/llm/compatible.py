"""Cliente real: cualquier endpoint compatible con Chat Completions de OpenAI (hoy, Gemini)."""

from __future__ import annotations

from typing import Any

from agent_framework import Content, Message
from agent_framework.openai import OpenAIChatCompletionClient
from openai import Timeout
from openai.types.chat import ChatCompletionMessage
from openai.types.chat.chat_completion_chunk import ChoiceDelta

from quindara.config import ConfigLLM

# Gemini 3 firma cada llamada a herramienta en `tool_calls[].extra_content` y responde 400 si la
# firma no vuelve en la petición siguiente. Agent Framework descarta ese campo, así que se guarda
# al leer la respuesta y se repone al enviar el historial.
_EXTRA = "extra_content"

# Los del SDK son 10 minutos y 2 reintentos. La espera es por cada lectura, no por todo el turno.
ESPERA = Timeout(30.0, connect=5.0)
REINTENTOS = 1


def _guardar_extra(
    mensaje: ChatCompletionMessage | ChoiceDelta, contenidos: list[Content]
) -> list[Content]:
    for llamada in mensaje.tool_calls or []:
        extra = getattr(llamada, _EXTRA, None)
        funcion = getattr(llamada, "function", None)
        if extra is None or funcion is None:
            continue
        for contenido in contenidos:
            if contenido.type == "function_call" and contenido.raw_representation is funcion:
                contenido.additional_properties[_EXTRA] = extra
    return contenidos


def _reponer_extra(mensaje: Message, preparados: list[dict[str, Any]]) -> list[dict[str, Any]]:
    extras = {
        contenido.call_id: contenido.additional_properties[_EXTRA]
        for contenido in mensaje.contents
        if contenido.type == "function_call" and _EXTRA in contenido.additional_properties
    }
    for preparado in preparados:
        for llamada in preparado.get("tool_calls", []):
            if llamada["id"] in extras:
                llamada[_EXTRA] = extras[llamada["id"]]
    return preparados


def crear_cliente_compatible(config: ConfigLLM) -> OpenAIChatCompletionClient[Any]:
    """Cliente de Chat Completions. No hace ninguna llamada al crearse."""
    cliente: OpenAIChatCompletionClient[Any] = OpenAIChatCompletionClient(
        model=config.modelo,
        api_key=config.api_key,
        base_url=config.base_url,
        response_parser=_guardar_extra,
        message_preparer=_reponer_extra,
    )
    # No se pasa un `async_client` propio: Agent Framework no lo cerraría.
    cliente.client.timeout = ESPERA
    cliente.client.max_retries = REINTENTOS
    return cliente
