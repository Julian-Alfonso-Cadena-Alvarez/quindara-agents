"""Agente de Estado de cuenta: prompt, herramientas y topes del turno."""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from importlib.resources import files
from time import perf_counter
from typing import Any

from agent_framework import (
    Agent,
    FunctionInvocationContext,
    FunctionInvocationLayer,
    FunctionMiddleware,
)

from quindara.agents.estado_cuenta.tools import crear_herramientas
from quindara.llm import ClienteChat
from quindara.tools.cuenta import RepositorioCuenta

NOMBRE = "estado_cuenta"
# Incluye los tokens de razonamiento, que en Gemini 3 no se pueden apagar: con 400 la respuesta
# puede salir cortada. La brevedad la pide el prompt.
MAX_TOKENS_RESPUESTA = 1500
RAZONAMIENTO = "low"
MAX_LLAMADAS_HERRAMIENTAS = 6

PROMPT = files(__package__).joinpath("prompt.md").read_text(encoding="utf-8")
_log = logging.getLogger(__name__)


class _TopeDeLlamadas(FunctionMiddleware):
    """Tope exacto de llamadas y registro de cada una, sin argumentos ni resultados.

    `max_function_calls` solo se revisa después de cada tanda: si el modelo pide diez llamadas en
    paralelo, Agent Framework ejecuta las diez.
    """

    def __init__(self) -> None:
        self._llamadas = 0

    async def process(
        self, context: FunctionInvocationContext, call_next: Callable[[], Awaitable[None]]
    ) -> None:
        self._llamadas += 1
        if self._llamadas > MAX_LLAMADAS_HERRAMIENTAS:
            context.result = "No se ejecutó: se alcanzó el tope de llamadas de este turno."
            _log.warning("agente=%s herramienta=%s omitida por tope", NOMBRE, context.function.name)
            return
        inicio, resultado = perf_counter(), "error"
        try:
            await call_next()
            resultado = "ok"
        finally:
            _log.info(
                "agente=%s herramienta=%s resultado=%s duracion_ms=%d",
                NOMBRE,
                context.function.name,
                resultado,
                (perf_counter() - inicio) * 1000,
            )


def crear_agente(cliente: ClienteChat, repositorio: RepositorioCuenta) -> Agent[Any]:
    """Agente para **un solo turno**: el tope de llamadas cuenta desde que se crea.

    `cliente` también debe ser de ese turno, porque aquí se le fija su tope. Lo cierra
    quien lo creó.
    """
    if not isinstance(cliente, FunctionInvocationLayer):
        raise TypeError("El cliente de chat no ejecuta herramientas")
    cliente.function_invocation_configuration["max_function_calls"] = MAX_LLAMADAS_HERRAMIENTAS
    return Agent(
        cliente,
        instructions=PROMPT,
        name=NOMBRE,
        tools=crear_herramientas(repositorio),
        default_options={"max_tokens": MAX_TOKENS_RESPUESTA, "reasoning_effort": RAZONAMIENTO},
        middleware=[_TopeDeLlamadas()],
    )
