"""Modelo falso determinista para pruebas y CI: sin red, sin costo y con guion programable."""

from __future__ import annotations

import json
import re
from collections.abc import AsyncIterable, Awaitable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from agent_framework import (
    BaseChatClient,
    ChatMiddlewareLayer,
    ChatResponse,
    ChatResponseUpdate,
    Content,
    FunctionInvocationLayer,
    Message,
    ResponseStream,
)
from agent_framework.observability import ChatTelemetryLayer

RESPUESTA_POR_DEFECTO = "Respuesta del modelo falso."


@dataclass(frozen=True)
class LlamadaHerramienta:
    """Paso del guion en el que el modelo pide ejecutar una herramienta."""

    nombre: str
    argumentos: Mapping[str, Any] = field(default_factory=dict)


# Un paso es un texto, una llamada o varias llamadas en paralelo.
type Paso = str | LlamadaHerramienta | Sequence[LlamadaHerramienta]


@dataclass(frozen=True)
class Peticion:
    """Lo que el modelo recibió en una llamada."""

    mensajes: list[Message]
    opciones: dict[str, Any]
    streaming: bool


class GuionAgotado(RuntimeError):
    """El agente llamó al modelo más veces que los pasos del guion."""


class ModeloFalso(
    FunctionInvocationLayer[Any],
    ChatMiddlewareLayer[Any],
    ChatTelemetryLayer[Any],
    BaseChatClient[Any],
):
    """Cliente de chat con las mismas capas que el real.

    Cada llamada al modelo consume un paso del `guion` y queda en `peticiones`. Sin guion responde
    siempre `RESPUESTA_POR_DEFECTO`, o un JSON válido si le piden salida estructurada.
    """

    OTEL_PROVIDER_NAME = "falso"

    def __init__(self, guion: Sequence[Paso] | None = None) -> None:
        super().__init__()
        self.model = "modelo-falso"
        self.guion = None if guion is None else list(guion)
        self.peticiones: list[Peticion] = []

    def _siguiente(
        self, messages: Sequence[Message], options: Mapping[str, Any], streaming: bool
    ) -> tuple[str, list[Content]]:
        """Registra la petición y devuelve su id y los contenidos del paso que toca."""
        self.peticiones.append(Peticion(list(messages), dict(options), streaming))
        numero = len(self.peticiones)
        if self.guion is None:
            paso: Paso = _por_defecto(options.get("response_format"))
        elif numero <= len(self.guion):
            paso = self.guion[numero - 1]
        else:
            raise GuionAgotado(f"Llamada {numero} al modelo; el guion tiene {len(self.guion)}")
        if isinstance(paso, str):
            return f"falso-{numero}", [Content.from_text(paso)]
        llamadas = [paso] if isinstance(paso, LlamadaHerramienta) else paso
        return f"falso-{numero}", [
            Content.from_function_call(
                call_id=f"llamada-{numero}-{i}",
                name=llamada.nombre,
                arguments=dict(llamada.argumentos),
            )
            for i, llamada in enumerate(llamadas, start=1)
        ]

    def _inner_get_response(
        self,
        *,
        messages: Sequence[Message],
        stream: bool,
        options: Mapping[str, Any],
        **kwargs: Any,
    ) -> Awaitable[ChatResponse] | ResponseStream[ChatResponseUpdate, ChatResponse]:
        if stream:
            return self._build_response_stream(
                self._transmitir(messages, options), response_format=options.get("response_format")
            )
        return self._responder(messages, options)

    async def _responder(
        self, messages: Sequence[Message], options: Mapping[str, Any]
    ) -> ChatResponse:
        identificador, contenidos = self._siguiente(messages, options, streaming=False)
        return ChatResponse(
            messages=[Message(role="assistant", contents=contenidos)],
            response_id=identificador,
            model=self.model,
            finish_reason=_motivo(contenidos),
            response_format=options.get("response_format"),
        )

    async def _transmitir(
        self, messages: Sequence[Message], options: Mapping[str, Any]
    ) -> AsyncIterable[ChatResponseUpdate]:
        identificador, contenidos = self._siguiente(messages, options, streaming=True)

        def fragmento(contents: list[Content], fin: bool = False) -> ChatResponseUpdate:
            return ChatResponseUpdate(
                contents=contents,
                role="assistant",
                response_id=identificador,
                message_id=identificador,
                model=self.model,
                finish_reason=_motivo(contenidos) if fin else None,
            )

        for contenido in contenidos:
            if contenido.type == "text":
                # Una palabra por fragmento, con sus espacios.
                for palabra in re.findall(r"\s*\S+\s*$|\s*\S+|\s+", contenido.text or ""):
                    yield fragmento([Content.from_text(palabra)])
            else:
                yield fragmento([contenido])
        yield fragmento([], fin=True)


def _por_defecto(formato: Any) -> str:
    """Con un esquema JSON, la primera opción de cada campo."""
    if not formato:
        return RESPUESTA_POR_DEFECTO
    campos = formato["json_schema"]["schema"]["properties"]
    return json.dumps({n: c.get("enum", [RESPUESTA_POR_DEFECTO])[0] for n, c in campos.items()})


def _motivo(contenidos: Sequence[Content]) -> Any:
    return "tool_calls" if any(c.type == "function_call" for c in contenidos) else "stop"
