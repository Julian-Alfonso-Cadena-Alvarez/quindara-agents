"""`POST /chat`: un turno de conversación como flujo SSE.

El flujo siempre termina en `respuesta` o `sin_cupo`. El texto del modelo se retiene hasta que está
completo y pasa el guardrail de salida. Los logs llevan solo metadatos: nunca el texto del chat, el
`session_id` ni el mensaje de un error, que puede repetir lo que se envió al proveedor.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncGenerator, Callable, Coroutine, Mapping, Sequence
from contextlib import aclosing
from dataclasses import dataclass
from time import perf_counter
from typing import Annotated, Any

from agent_framework import Content, Message
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import SecretStr, StringConstraints
from starlette.types import Send

from quindara.acceso import Restantes
from quindara.agents.comun import RELLENO_DEL_TOPE, AgenteChat, Fuente
from quindara.api import eventos
from quindara.api.acceso import MensajePermitido, PeticionConCodigo
from quindara.api.agentes import agente_fijo, agentes_del_canal
from quindara.api.certificados import Conninfo
from quindara.api.sesion import SesionAbierta, SesionDePeticion
from quindara.guardrails import revisar_entrada, revisar_salida
from quindara.interagent import ConsultasDelTurno, PasoConsulta, fue_consultado
from quindara.llm import ClienteChat, crear_cliente
from quindara.orchestrator.enrutador import NOMBRE as ORQUESTADOR
from quindara.orchestrator.enrutador import elegir
from quindara.privacidad import enmascarar_estructura
from quindara.sesion import Turno, guardar_turno
from quindara.tools.resumen import (
    creditos_de_resultado,
    pendiente_de_resultado,
    resumen_de_resultado,
)

SIN_AGENTE = "Por ahora no hay un agente disponible en este canal."
NINGUN_AGENTE = (
    "No puedo ayudarte con eso en este chat. Puedo responderte sobre tus créditos y sobre los "
    "productos y las reglas de Quindara. Para lo demás, te sugiero hablar con un asesor."
)
NINGUN_AGENTE_INTERNO = (
    "No puedo ayudarte con eso en este chat. Puedo responderte sobre tus vacaciones, tu nómina y "
    "el reglamento interno. Para lo demás, te sugiero hablar con una persona de Talento Humano."
)
FALLO = (
    "Lo siento, tuve un problema y no pude responder tu mensaje. "
    "Inténtalo de nuevo en unos minutos o pide hablar con un asesor."
)

_log = logging.getLogger(__name__)
_tareas: set[asyncio.Task[None]] = set()  # asyncio solo guarda referencias débiles

# Mensajes que le quedan al código y a la conversación.
CABECERAS_RESTANTES = ("X-Restantes-Codigo", "X-Restantes-Conversacion")

router = APIRouter()


class PeticionChat(PeticionConCodigo):
    """`token_turnstile` se acepta por contrato, pero todavía no se valida."""

    mensaje: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
    token_turnstile: SecretStr | None = None


class RespuestaIncompleta(Exception):
    """El modelo no dio un texto final completo; el motivo es apto para logs."""


@dataclass(frozen=True, slots=True)
class Contexto:
    """Lo que necesita un turno. Nada se comparte con otras peticiones."""

    mensaje: str
    abierta: SesionAbierta
    conninfo: str
    agentes: tuple[AgenteChat, ...]  # los que puede elegir el orquestador
    fijo: AgenteChat | None  # si hay uno, atiende sin pasar por el orquestador
    fabrica: Callable[[], ClienteChat]


@dataclass(slots=True)
class Respuesta:
    """Lo que verá la persona, una vez termina el agente, y quién lo escribió."""

    agente: AgenteChat | None = None  # sigue en `None` si el turno no llegó a un agente
    texto: str = ""
    fuentes: Sequence[Fuente] = ()


def fabrica_de_cliente() -> Callable[[], ClienteChat]:
    return crear_cliente


class _RespuestaSSE(StreamingResponse):
    """Cierra el generador también si el navegador se va mientras se le envía un evento."""

    def __init__(self, flujo: AsyncGenerator[bytes], cabeceras: Mapping[str, str]) -> None:
        super().__init__(
            flujo,
            media_type="text/event-stream",
            headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no", **cabeceras},
        )
        self._flujo = flujo

    async def stream_response(self, send: Send) -> None:
        async with aclosing(self._flujo):
            await super().stream_response(send)


@router.post("/chat", response_class=StreamingResponse)
async def chat(
    cuerpo: PeticionChat,
    # Va antes que la sesión: sin permiso no se escribe nada en la base.
    restantes: MensajePermitido,
    abierta: SesionDePeticion,
    conninfo: Conninfo,
    agentes: Annotated[tuple[AgenteChat, ...], Depends(agentes_del_canal)],
    fijo: Annotated[AgenteChat | None, Depends(agente_fijo)],
    fabrica: Annotated[Callable[[], ClienteChat], Depends(fabrica_de_cliente)],
) -> StreamingResponse:
    """Responde un mensaje con eventos SSE."""
    return _RespuestaSSE(
        _turno(Contexto(cuerpo.mensaje, abierta, conninfo, agentes, fijo, fabrica)),
        _cabeceras(restantes),
    )


def _cabeceras(restantes: Restantes | None) -> dict[str, str]:
    if restantes is None:
        return {}
    valores = (str(restantes.codigo), str(restantes.conversacion))
    return dict(zip(CABECERAS_RESTANTES, valores, strict=True))


async def _turno(ctx: Contexto) -> AsyncGenerator[bytes]:
    if not ctx.agentes:
        _log.info("canal=%s fin=sin_agente", ctx.abierta.sesion.canal)
        yield eventos.respuesta(SIN_AGENTE)
        return

    inicio = perf_counter()
    respuesta = Respuesta()
    entrada = revisar_entrada(ctx.mensaje)
    if entrada.mensaje is not None:
        _registrar_fin(respuesta, inicio, f"bloqueo regla={entrada.regla}")
        yield eventos.respuesta(entrada.mensaje, bloqueo="entrada")
        return

    try:
        async with aclosing(_atender(ctx, respuesta)) as pasos:
            async for evento in pasos:
                yield evento
    except Exception as error:
        if es_falta_de_cupo(error):
            _registrar_fin(respuesta, inicio, "sin_cupo motivo=proveedor")
            yield eventos.sin_cupo("proveedor")
        else:
            _registrar_fin(respuesta, inicio, f"error tipo={_tipo_de_error(error)}", logging.ERROR)
            yield eventos.respuesta(FALLO, fallo=True)
        return

    salida = revisar_salida(respuesta.texto, respuesta.agente.prompt if respuesta.agente else None)
    if salida.mensaje is not None:
        _registrar_fin(respuesta, inicio, f"bloqueo regla={salida.regla}")
        yield eventos.respuesta(salida.mensaje, bloqueo="salida")
        return
    try:
        yield eventos.respuesta(respuesta.texto, respuesta.fuentes)
    finally:  # también si el navegador cierra apenas recibe la respuesta
        # Se guarda aunque nadie atienda el tema: sin ese turno, un "¿y mañana?" se leería como
        # seguimiento de lo anterior.
        await _hasta_el_final(_guardar(ctx, respuesta.texto))
        _registrar_fin(respuesta, inicio, "respuesta")


async def _atender(ctx: Contexto, respuesta: Respuesta) -> AsyncGenerator[bytes]:
    """Elige el agente y lo corre, los dos con el mismo cliente del modelo."""
    # En un hilo: lee `.env` y prepara TLS.
    cliente = await asyncio.to_thread(ctx.fabrica)
    try:
        agente = ctx.fijo
        if agente is None:
            inicio = perf_counter()
            decision = await elegir(cliente, ctx.agentes, ctx.mensaje, ctx.abierta.historial)
            agente = decision.elegido
            elegido = agente.nombre if agente else None
            duracion = (perf_counter() - inicio) * 1000
            _log.info("agente=%s elegido=%s duracion_ms=%d", ORQUESTADOR, elegido, duracion)
            yield eventos.enrutamiento([a.nombre for a in ctx.agentes], elegido, decision.motivo)
        if agente is None:
            interno = ctx.abierta.sesion.canal == "interno"
            respuesta.texto = NINGUN_AGENTE_INTERNO if interno else NINGUN_AGENTE
            return
        respuesta.agente = agente
        yield eventos.agente_activo(agente.nombre)
        async with aclosing(_correr_agente(ctx, cliente, agente, respuesta)) as pasos:
            async for evento in pasos:
                yield evento
    finally:
        await _hasta_el_final(_cerrar(cliente))


async def _correr_agente(
    ctx: Contexto, cliente: ClienteChat, definicion: AgenteChat, respuesta: Respuesta
) -> AsyncGenerator[bytes]:
    """Emite un evento por herramienta y por consulta a otro agente, y deja en `respuesta` la final.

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

    consultas = ConsultasDelTurno(cliente, ctx.agentes)
    agente = definicion.crear(cliente)
    async with agente.run(
        mensajes,
        stream=True,
        function_invocation_kwargs=consultas.kwargs(definicion.nombre, ctx.abierta.sesion),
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
                    # Lo que hizo el agente consultado va antes: ya terminó cuando esto llega.
                    for paso in consultas.tomar_pasos():
                        if isinstance(paso, PasoConsulta):
                            yield eventos.consulta_agente(paso)
                        else:
                            yield _evento_herramienta(paso.agente, paso.llamada, paso.resultado)
                    llamada = llamadas.pop(contenido.call_id)
                    if not fue_consultado(contenido):
                        yield _evento_herramienta(
                            definicion.nombre, llamada, contenido, definicion.leer_datos
                        )
                    if pendiente := pendiente_de_resultado(contenido):
                        yield eventos.pendiente_aprobacion(pendiente)
                    textos.clear()
                    fin = None  # el de la llamada anterior no dice nada de lo que sigue
                elif contenido.type == "text":
                    textos.append(contenido.text or "")

    texto = "".join(textos).strip()
    if not texto:
        raise RespuestaIncompleta("vacia")
    if texto == RELLENO_DEL_TOPE:
        raise RespuestaIncompleta("tope_de_herramientas")
    # Un texto cortado puede terminar a mitad de una cifra. Solo `stop` dice que está completo: con
    # `length` faltaron tokens y sin señal se cayó la conexión.
    if fin != "stop":
        raise RespuestaIncompleta(f"cortada fin={fin}")
    if definicion.leer_citas is not None:
        texto, respuesta.fuentes = definicion.leer_citas(texto, resultados)
        if not texto:
            raise RespuestaIncompleta("solo_citas")
    respuesta.texto = texto


def _evento_herramienta(
    agente: str,
    llamada: Content,
    resultado: Content,
    leer_datos: Callable[[str, str], dict[str, object] | None] | None = None,
) -> bytes:
    datos = None
    if leer_datos is not None and resultado.exception is None:
        datos = leer_datos(llamada.name or "", str(resultado.result))
    return eventos.herramienta(
        agente,
        llamada.name or "",
        enmascarar_estructura(llamada.parse_arguments() or {}),
        resumen_de_resultado(resultado),
        creditos_de_resultado(resultado),
        datos,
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


def es_falta_de_cupo(error: BaseException) -> bool:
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


def _registrar_fin(
    respuesta: Respuesta, inicio: float, fin: str, nivel: int = logging.INFO
) -> None:
    nombre = respuesta.agente.nombre if respuesta.agente else None
    duracion = (perf_counter() - inicio) * 1000
    _log.log(nivel, "agente=%s duracion_ms=%d fin=%s", nombre, duracion, fin)
