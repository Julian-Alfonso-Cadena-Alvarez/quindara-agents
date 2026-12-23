"""`POST /chat`: un turno de conversación como flujo SSE.

El flujo siempre termina en `respuesta` o `sin_cupo`. El texto del modelo se retiene hasta que está
completo y pasa el guardrail de salida. Los logs llevan solo metadatos: nunca el texto del chat, el
`session_id` ni el mensaje de un error, que puede repetir lo que se envió al proveedor.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncGenerator, Callable, Coroutine, Sequence
from contextlib import aclosing
from dataclasses import dataclass
from time import perf_counter
from typing import Annotated, Any

from agent_framework import Content, Message
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import SecretStr, StringConstraints
from starlette.types import Send

from quindara.agents.comun import AgenteChat, Fuente
from quindara.api import eventos
from quindara.api.agentes import agente_que_atiende
from quindara.api.certificados import Conninfo
from quindara.api.sesion import PeticionSesion, SesionAbierta, SesionDePeticion
from quindara.guardrails import revisar_entrada, revisar_salida
from quindara.llm import ClienteChat, crear_cliente
from quindara.privacidad import enmascarar_estructura
from quindara.sesion import Turno, guardar_turno, kwargs_de_sesion
from quindara.tools.resumen import resumen_de_resultado

SIN_AGENTE = "Por ahora no hay un agente disponible en este canal."
FALLO = (
    "Lo siento, tuve un problema y no pude responder tu mensaje. "
    "Inténtalo de nuevo en unos minutos o pide hablar con un asesor."
)
# Texto en inglés que Agent Framework pone cuando se agota el tope y el modelo no escribe nada.
_RELLENO_DEL_TOPE = "Function invocation limit reached before a final answer could be produced."

_log = logging.getLogger(__name__)
_tareas: set[asyncio.Task[None]] = set()  # asyncio solo guarda referencias débiles

router = APIRouter()


class PeticionChat(PeticionSesion):
    """Los dos últimos campos se aceptan por contrato; se validan desde T032–T034."""

    mensaje: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
    codigo_acceso: SecretStr | None = None
    token_turnstile: SecretStr | None = None


class RespuestaIncompleta(Exception):
    """El modelo no dio un texto final completo; el motivo es apto para logs."""


@dataclass(frozen=True, slots=True)
class Contexto:
    """Lo que necesita un turno. Nada se comparte con otras peticiones."""

    mensaje: str
    abierta: SesionAbierta
    conninfo: str
    agente: AgenteChat | None
    fabrica: Callable[[], ClienteChat]


@dataclass(slots=True)
class Respuesta:
    """Lo que verá la persona, una vez termina el agente."""

    texto: str = ""
    fuentes: Sequence[Fuente] = ()


def fabrica_de_cliente() -> Callable[[], ClienteChat]:
    return crear_cliente


class _RespuestaSSE(StreamingResponse):
    """Cierra el generador también si el navegador se va mientras se le envía un evento."""

    def __init__(self, flujo: AsyncGenerator[bytes]) -> None:
        super().__init__(
            flujo,
            media_type="text/event-stream",
            headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
        )
        self._flujo = flujo

    async def stream_response(self, send: Send) -> None:
        async with aclosing(self._flujo):
            await super().stream_response(send)


@router.post("/chat", response_class=StreamingResponse)
async def chat(
    cuerpo: PeticionChat,
    abierta: SesionDePeticion,
    conninfo: Conninfo,
    agente: Annotated[AgenteChat | None, Depends(agente_que_atiende)],
    fabrica: Annotated[Callable[[], ClienteChat], Depends(fabrica_de_cliente)],
) -> StreamingResponse:
    """Responde un mensaje con eventos SSE."""
    return _RespuestaSSE(_turno(Contexto(cuerpo.mensaje, abierta, conninfo, agente, fabrica)))


async def _turno(ctx: Contexto) -> AsyncGenerator[bytes]:
    agente = ctx.agente
    if agente is None:
        _log.info("canal=%s fin=sin_agente", ctx.abierta.sesion.canal)
        yield eventos.respuesta(SIN_AGENTE)
        return

    inicio = perf_counter()
    yield eventos.agente_activo(agente.nombre)
    entrada = revisar_entrada(ctx.mensaje)
    if entrada.mensaje is not None:
        _registrar_fin(agente, inicio, f"bloqueo regla={entrada.regla}")
        yield eventos.respuesta(entrada.mensaje)
        return

    respuesta = Respuesta()
    try:
        async with aclosing(_correr_agente(ctx, agente, respuesta)) as pasos:
            async for evento in pasos:
                yield evento
    except Exception as error:
        if _es_falta_de_cupo(error):
            _registrar_fin(agente, inicio, "sin_cupo motivo=proveedor")
            yield eventos.sin_cupo("proveedor")
        else:
            _registrar_fin(agente, inicio, f"error tipo={_tipo_de_error(error)}", logging.ERROR)
            yield eventos.respuesta(FALLO)
        return

    salida = revisar_salida(respuesta.texto, agente.prompt)
    if salida.mensaje is not None:
        _registrar_fin(agente, inicio, f"bloqueo regla={salida.regla}")
        yield eventos.respuesta(salida.mensaje)
        return
    try:
        yield eventos.respuesta(respuesta.texto, respuesta.fuentes)
    finally:  # también si el navegador cierra apenas recibe la respuesta
        await _hasta_el_final(_guardar(ctx, respuesta.texto))
        _registrar_fin(agente, inicio, "respuesta")


async def _correr_agente(
    ctx: Contexto, definicion: AgenteChat, respuesta: Respuesta
) -> AsyncGenerator[bytes]:
    """Emite un evento por herramienta y deja en `respuesta` la respuesta final del modelo.

    Lo que el modelo escribe antes de llamar una herramienta se descarta.
    """
    mensajes = [
        mensaje
        for turno in ctx.abierta.historial
        for mensaje in (Message("user", [turno.usuario]), Message("assistant", [turno.respuesta]))
    ]
    mensajes.append(Message("user", [ctx.mensaje]))
    llamadas: dict[str | None, Content] = {}
    textos: list[str] = []
    resultados: list[str] = []
    fin: str | None = None

    # En un hilo: lee `.env` y prepara TLS.
    cliente = await asyncio.to_thread(ctx.fabrica)
    try:
        agente = definicion.crear(cliente)
        async with agente.run(
            mensajes,
            stream=True,
            function_invocation_kwargs=kwargs_de_sesion(ctx.abierta.sesion),
        ) as flujo:
            async for fragmento in flujo:
                fin = fragmento.finish_reason or fin
                for contenido in fragmento.contents:
                    if contenido.type == "function_call":
                        # Los argumentos pueden llegar en trozos con el mismo `call_id`.
                        previo = llamadas.get(contenido.call_id)
                        llamadas[contenido.call_id] = previo + contenido if previo else contenido
                        textos.clear()
                    elif contenido.type == "function_result":
                        if contenido.exception is None:
                            resultados.append(str(contenido.result))
                        yield _evento_herramienta(
                            definicion.nombre, llamadas.pop(contenido.call_id), contenido
                        )
                        textos.clear()
                    elif contenido.type == "text":
                        textos.append(contenido.text or "")
    finally:
        await _hasta_el_final(_cerrar(cliente))

    texto = "".join(textos).strip()
    # Un texto cortado puede terminar a mitad de una cifra.
    if fin == "length":
        raise RespuestaIncompleta("cortada_por_tokens")
    if not texto:
        raise RespuestaIncompleta("vacia")
    if texto == _RELLENO_DEL_TOPE:
        raise RespuestaIncompleta("tope_de_herramientas")
    if definicion.leer_citas is not None:
        texto, respuesta.fuentes = definicion.leer_citas(texto, resultados)
        if not texto:
            raise RespuestaIncompleta("solo_citas")
    respuesta.texto = texto


def _evento_herramienta(agente: str, llamada: Content, resultado: Content) -> bytes:
    return eventos.herramienta(
        agente,
        llamada.name or "",
        enmascarar_estructura(llamada.parse_arguments() or {}),
        resumen_de_resultado(resultado),
    )


async def _hasta_el_final(corrutina: Coroutine[Any, Any, None]) -> None:
    """Espera la corrutina; si cancelan la petición, sigue sola hasta terminar."""
    tarea = asyncio.create_task(corrutina)
    _tareas.add(tarea)
    tarea.add_done_callback(_tareas.discard)
    await asyncio.shield(tarea)


async def _cerrar(cliente: ClienteChat) -> None:
    try:
        await cliente.close()
    except Exception as error:
        _log.error("no se pudo cerrar el modelo tipo=%s", type(error).__name__)


async def _guardar(ctx: Contexto, texto: str) -> None:
    """Guarda el turno. Si falla, la respuesta ya se emitió: solo queda registrarlo."""
    turno = Turno(ctx.mensaje, texto)
    try:
        await asyncio.to_thread(guardar_turno, ctx.conninfo, ctx.abierta.sesion, turno)
    except Exception as error:
        _log.error("no se pudo guardar el turno tipo=%s", type(error).__name__)


def _cadena(error: BaseException) -> list[BaseException]:
    """El error y sus causas; Agent Framework envuelve los del proveedor."""
    cadena: list[BaseException] = []
    actual: BaseException | None = error
    while actual is not None and actual not in cadena:
        cadena.append(actual)
        actual = actual.__cause__
    return cadena


def _es_falta_de_cupo(error: BaseException) -> bool:
    """429 como estado HTTP o, con el flujo ya abierto, como código dentro de un evento."""
    return any(
        str(getattr(causa, atributo, None)) == "429"
        for causa in _cadena(error)
        for atributo in ("status_code", "code")
    )


def _tipo_de_error(error: Exception) -> str:
    if isinstance(error, RespuestaIncompleta):
        return f"RespuestaIncompleta motivo={error}"
    return type(_cadena(error)[-1]).__name__


def _registrar_fin(agente: AgenteChat, inicio: float, fin: str, nivel: int = logging.INFO) -> None:
    duracion = (perf_counter() - inicio) * 1000
    _log.log(nivel, "agente=%s duracion_ms=%d fin=%s", agente.nombre, duracion, fin)
