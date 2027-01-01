"""Turnos contra la aplicación real, con el instante en que sale cada evento.

Se llama a la app por su interfaz ASGI, en el mismo proceso: pasa por los mismos middlewares, ruta,
sesión, guardrails y agente que una petición de la página, sin abrir un puerto. El cliente de
pruebas de Starlette no sirve aquí porque entrega el cuerpo completo al final y se pierden los
tiempos.
"""

from __future__ import annotations

import asyncio
import json
import os
from collections.abc import Callable, Mapping, MutableMapping
from dataclasses import dataclass
from time import perf_counter
from typing import Any, Literal

from starlette.types import ASGIApp

type Decision = Literal["aprobar", "rechazar"]
type TipoPendiente = Literal["acuerdo", "vacaciones"]

# Por el `tipo` del evento `pendiente_aprobacion`, la ruta donde se decide.
_RUTAS: Mapping[str, tuple[TipoPendiente, str]] = {
    "acuerdo": ("acuerdo", "acuerdos"),
    "vacaciones": ("vacaciones", "vacaciones"),
}


class ErrorChat(RuntimeError):
    """`/chat` no respondió un flujo de eventos completo, o no se pudo decidir lo pendiente."""


@dataclass(frozen=True, slots=True)
class EventoMedido:
    t_ms: int  # desde que se envió el mensaje
    evento: str
    datos: dict[str, Any]


@dataclass(frozen=True, slots=True)
class Decidido:
    """Lo que respondió la API al aprobar o rechazar."""

    tipo: TipoPendiente
    id: int
    estado: str
    saldo: dict[str, str] | None  # los días de la conversación; solo en vacaciones


class Conversador:
    """Envía mensajes a `/chat` y deja `pausa_s` segundos entre un turno y el siguiente.

    La pausa vale para todas las conversaciones que use el mismo objeto y no entra en los tiempos.
    """

    def __init__(self, app: ASGIApp, pausa_s: float = 0) -> None:
        # En el mismo proceso no hay visitantes: sin código ni topes.
        os.environ.setdefault("LIVE_MODE", "local")
        self._app = app
        self._pausa_s = pausa_s
        self._ultimo: float | None = None

    async def enviar(
        self, canal: str, persona_id: int, session_id: str, mensaje: str
    ) -> list[EventoMedido]:
        if self._ultimo is not None:
            await asyncio.sleep(max(0.0, self._ultimo + self._pausa_s - perf_counter()))
        cuerpo = {
            "session_id": session_id,
            "canal": canal,
            "persona_id": persona_id,
            "mensaje": mensaje,
        }
        try:
            return await _conversar(self._app, cuerpo)
        finally:
            self._ultimo = perf_counter()

    async def decidir(self, session_id: str, tipo: str, id: int, decision: Decision) -> Decidido:
        """Aprueba o rechaza lo pendiente como lo hace la página: con la sesión que lo pidió.

        `tipo` e `id` son los del evento `pendiente_aprobacion`.
        """
        if tipo not in _RUTAS:
            raise ErrorChat(f"no se sabe cómo decidir algo de tipo {tipo}")
        conocido, recurso = _RUTAS[tipo]
        partes: list[bytes] = []
        ruta = f"/{recurso}/{id}/aprobar"
        estado = await _pedir(
            self._app, ruta, {"decision": decision}, partes.append, session_id=session_id
        )
        if estado != 200:
            raise ErrorChat(f"{ruta} respondió {estado}")
        datos = json.loads(b"".join(partes))
        return Decidido(conocido, id, datos["estado"], datos.get("saldo"))


async def _conversar(app: ASGIApp, cuerpo: dict[str, Any]) -> list[EventoMedido]:
    eventos: list[EventoMedido] = []
    resto = b""
    inicio = perf_counter()

    def leer(trozo: bytes) -> None:
        nonlocal resto
        t_ms = round((perf_counter() - inicio) * 1000)
        *bloques, resto = (resto + trozo).split(b"\n\n")
        eventos.extend(_evento(t_ms, bloque.decode()) for bloque in bloques)

    estado = await _pedir(app, "/chat", cuerpo, leer)
    if estado != 200:
        raise ErrorChat(f"/chat respondió {estado}")
    if resto or not eventos or eventos[-1].evento not in ("respuesta", "sin_cupo"):
        raise ErrorChat("/chat cortó el flujo sin una respuesta final")
    return eventos


async def _pedir(
    app: ASGIApp,
    ruta: str,
    datos: dict[str, Any],
    al_llegar: Callable[[bytes], None],
    session_id: str | None = None,
) -> int:
    """Entrega cada trozo de una respuesta 200 apenas sale y devuelve el estado HTTP."""
    cuerpo = json.dumps(datos).encode()
    identidad = [] if session_id is None else [(b"x-session-id", session_id.encode())]
    alcance = {
        "type": "http",
        "asgi": {"version": "3.0", "spec_version": "2.4"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": ruta,
        "raw_path": ruta.encode(),
        "query_string": b"",
        "root_path": "",
        "headers": [
            (b"host", b"localhost"),
            (b"content-type", b"application/json"),
            (b"content-length", str(len(cuerpo)).encode()),
            *identidad,
        ],
        "client": ("127.0.0.1", 0),
        "server": ("localhost", 8000),
    }
    estado = 0
    enviado = False

    async def recibir() -> MutableMapping[str, Any]:
        nonlocal enviado
        if enviado:
            await asyncio.Event().wait()  # el navegador nunca se desconecta
        enviado = True
        return {"type": "http.request", "body": cuerpo, "more_body": False}

    async def emitir(mensaje: MutableMapping[str, Any]) -> None:
        nonlocal estado
        if mensaje["type"] == "http.response.start":
            estado = mensaje["status"]
        elif mensaje["type"] == "http.response.body" and estado == 200:
            al_llegar(mensaje.get("body", b""))

    await app(alcance, recibir, emitir)
    return estado


def _evento(t_ms: int, bloque: str) -> EventoMedido:
    campos = dict(linea.split(": ", 1) for linea in bloque.split("\n"))
    return EventoMedido(t_ms, campos["event"], json.loads(campos["data"]))
