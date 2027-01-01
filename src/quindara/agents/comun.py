"""Lo que comparten los agentes: cómo los usa `/chat` y los topes de cada turno."""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from time import perf_counter
from typing import Any

from agent_framework import (
    Agent,
    FunctionInvocationContext,
    FunctionInvocationLayer,
    FunctionMiddleware,
    FunctionTool,
)

from quindara.llm import ClienteChat

# Incluye los tokens de razonamiento, que en Gemini 3 no se pueden apagar: con 400 la respuesta
# puede salir cortada. La brevedad la pide el prompt.
MAX_TOKENS_RESPUESTA = 1500
RAZONAMIENTO = "low"
MAX_LLAMADAS_HERRAMIENTAS = 6
# Texto en inglés que Agent Framework pone cuando se agota el tope y el modelo no escribe nada.
RELLENO_DEL_TOPE = "Function invocation limit reached before a final answer could be produced."

_CLAVE_LLAMADAS = "llamadas_quindara"

_log = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class Fuente:
    """Sección de los lineamientos que sustenta una respuesta."""

    documento: str
    titulo: str
    seccion: str
    ancla: str


@dataclass(frozen=True, slots=True)
class AgenteChat:
    """Un agente que puede atender en `/chat`."""

    nombre: str
    descripcion: str  # lo que atiende, en una línea: con ella decide el orquestador
    prompt: str  # el guardrail de salida bloquea las respuestas que lo copian
    crear: Callable[[ClienteChat], Agent[Any]]  # para un solo turno
    # Recibe el texto del modelo y los resultados de sus herramientas en ese turno; devuelve el
    # texto sin marcas y las fuentes citadas. Sin él, la respuesta sale tal cual.
    leer_citas: Callable[[str, Sequence[str]], tuple[str, list[Fuente]]] | None = None
    # Recibe el nombre y el resultado de una herramienta suya; devuelve los `datos` de su evento, o
    # `None`. Sin él, y siempre que otro agente lo consulta, los eventos no llevan datos.
    leer_datos: Callable[[str, str], dict[str, object] | None] | None = None


@dataclass(slots=True)
class Llamadas:
    """Herramientas usadas en un turno. La comparten los agentes que se consultan entre sí."""

    total: int = 0

    def kwargs(self) -> dict[str, Any]:
        """Para sumar a `function_invocation_kwargs`."""
        return {_CLAVE_LLAMADAS: self}


class _TopeDeLlamadas(FunctionMiddleware):
    """Tope exacto de llamadas y registro de cada una, sin argumentos ni resultados.

    `max_function_calls` solo se revisa después de cada tanda: si el modelo pide diez llamadas en
    paralelo, Agent Framework ejecuta las diez.
    """

    def __init__(self, agente: str) -> None:
        self._agente = agente
        self._propias = Llamadas()  # si la corrida no trae las del turno

    async def process(
        self, context: FunctionInvocationContext, call_next: Callable[[], Awaitable[None]]
    ) -> None:
        llamadas = context.kwargs.get(_CLAVE_LLAMADAS, self._propias)
        llamadas.total += 1
        nombre = context.function.name
        if llamadas.total > MAX_LLAMADAS_HERRAMIENTAS:
            context.result = "No se ejecutó: se alcanzó el tope de llamadas de este turno."
            _log.warning("agente=%s herramienta=%s omitida por tope", self._agente, nombre)
            return
        inicio, resultado = perf_counter(), "error"
        try:
            await call_next()
            resultado = "ok"
        finally:
            _log.info(
                "agente=%s herramienta=%s resultado=%s duracion_ms=%d",
                self._agente,
                nombre,
                resultado,
                (perf_counter() - inicio) * 1000,
            )


def agente_con_topes(
    cliente: ClienteChat, nombre: str, prompt: str, herramientas: Sequence[FunctionTool]
) -> Agent[Any]:
    """Agente para **un solo turno**: el tope de llamadas cuenta desde que se crea.

    `cliente` también debe ser de ese turno, porque aquí se le fija su tope. Lo cierra
    quien lo creó.
    """
    if not isinstance(cliente, FunctionInvocationLayer):
        raise TypeError("El cliente de chat no ejecuta herramientas")
    cliente.function_invocation_configuration["max_function_calls"] = MAX_LLAMADAS_HERRAMIENTAS
    return Agent(
        cliente,
        instructions=prompt,
        name=nombre,
        tools=herramientas,
        default_options={"max_tokens": MAX_TOKENS_RESPUESTA, "reasoning_effort": RAZONAMIENTO},
        middleware=[_TopeDeLlamadas(nombre)],
    )
