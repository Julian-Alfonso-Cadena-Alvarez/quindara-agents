"""Entrada al chat en vivo: `POST /acceso` y la dependencia que cuenta cada mensaje de `/chat`."""

from __future__ import annotations

import os
from collections import deque
from collections.abc import Callable
from threading import Lock
from time import monotonic
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field, SecretStr, StrictInt

from quindara.acceso import (
    ModoEnVivo,
    Restantes,
    SinAcceso,
    gastar_mensaje,
    modo_en_vivo,
    revisar_codigo,
)
from quindara.api import eventos
from quindara.api.certificados import Conninfo, repositorio_cuenta, repositorio_talento
from quindara.api.sesion import PeticionSesion
from quindara.config import fecha_referencia_desde_entorno
from quindara.datos_del_dia import renovar_si_cambio_el_dia
from quindara.ficha import Ficha, FichaColaborador, crear_ficha, crear_ficha_colaborador
from quindara.personajes import PERSONAJES
from quindara.tools.cuenta import RepositorioCuenta
from quindara.tools.talento import RepositorioTalento

MAX_FALLOS = 10
VENTANA_S = 15 * 60.0
_MAX_DIRECCIONES = 10_000

router = APIRouter()
Codigo = Annotated[SecretStr, Field(max_length=100)]


class LimiteDeFallos:
    """Códigos equivocados por dirección IP, en memoria: la API corre en un solo proceso.

    Frena a quien prueba códigos en serie. No es lo que los protege: eso lo hace su longitud.
    """

    def __init__(self, reloj: Callable[[], float] = monotonic) -> None:
        self._reloj = reloj
        self._fallos: dict[str, deque[float]] = {}
        self._candado = Lock()

    def revisar(self, ip: str) -> None:
        with self._candado:
            if len(self._vigentes(ip)) >= MAX_FALLOS:
                raise SinAcceso("muchos_intentos")

    def anotar(self, ip: str) -> None:
        with self._candado:
            vigentes = self._vigentes(ip)
            vigentes.append(self._reloj())
            self._fallos.pop(ip, None)  # vuelve a entrar de última
            self._fallos[ip] = vigentes
            if len(self._fallos) > _MAX_DIRECCIONES:
                del self._fallos[next(iter(self._fallos))]

    def _vigentes(self, ip: str) -> deque[float]:
        fallos = self._fallos.get(ip, deque())
        while fallos and fallos[0] <= self._reloj() - VENTANA_S:
            fallos.popleft()
        return fallos


_limite = LimiteDeFallos()


def limite_de_fallos() -> LimiteDeFallos:
    return _limite


def _ip(peticion: Request) -> str:
    """En Render la conexión llega de su proxy y la dirección real, en la cabecera."""
    if os.environ.get("RENDER"):
        primera = peticion.headers.get("x-forwarded-for", "").split(",")[0].strip()
        if primera:
            return primera
    return peticion.client.host if peticion.client else ""


Modo = Annotated[ModoEnVivo, Depends(modo_en_vivo)]
Limite = Annotated[LimiteDeFallos, Depends(limite_de_fallos)]


def _revisar(peticion: Request, conninfo: str, codigo: str, limite: LimiteDeFallos) -> Restantes:
    ip = _ip(peticion)
    limite.revisar(ip)
    try:
        restantes = revisar_codigo(conninfo, codigo)
    except SinAcceso as error:
        if error.motivo == "codigo_invalido":
            limite.anotar(ip)
        raise
    renovar_si_cambio_el_dia(conninfo)
    return restantes


class PeticionAcceso(BaseModel):
    codigo_acceso: Codigo


class Acceso(BaseModel):
    restantes_codigo: int
    restantes_conversacion: int


# `def` y no `async def`: psycopg bloquea, y así FastAPI las corre en un hilo aparte.
@router.post("/acceso", response_model=Acceso)
def entrar(
    cuerpo: PeticionAcceso, peticion: Request, conninfo: Conninfo, modo: Modo, limite: Limite
) -> Acceso | Response:
    """Comprueba el código sin gastar mensajes y deja listos los datos del día."""
    try:
        if modo == "off":
            raise SinAcceso("apagado")
        restantes = _revisar(peticion, conninfo, cuerpo.codigo_acceso.get_secret_value(), limite)
    except SinAcceso as error:
        return _rechazo(error)
    return Acceso(restantes_codigo=restantes.codigo, restantes_conversacion=restantes.conversacion)


def _rechazo(error: SinAcceso) -> Response:
    muchos = error.motivo == "muchos_intentos"
    estado = status.HTTP_429_TOO_MANY_REQUESTS if muchos else status.HTTP_403_FORBIDDEN
    return JSONResponse({"motivo": error.motivo}, estado)


class PeticionFicha(BaseModel):
    persona_id: StrictInt
    canal: Literal["clientes", "interno"] = "clientes"
    codigo_acceso: Codigo | None = None


@router.post("/ficha", response_model=Ficha | FichaColaborador)
def ficha(
    cuerpo: PeticionFicha,
    peticion: Request,
    conninfo: Conninfo,
    repositorio: Annotated[RepositorioCuenta, Depends(repositorio_cuenta)],
    talento: Annotated[RepositorioTalento, Depends(repositorio_talento)],
    modo: Modo,
    limite: Limite,
) -> Ficha | FichaColaborador | Response:
    """La ficha de un personaje, con los datos de hoy. No gasta mensajes."""
    try:
        if modo == "off":
            raise SinAcceso("apagado")
        if modo == "on":
            codigo = cuerpo.codigo_acceso.get_secret_value() if cuerpo.codigo_acceso else ""
            _revisar(peticion, conninfo, codigo, limite)
    except SinAcceso as error:
        return _rechazo(error)
    # Solo los personajes de la demo: el resto de la base no se puede recorrer.
    if not any(p.canal == cuerpo.canal and p.persona_id == cuerpo.persona_id for p in PERSONAJES):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Persona no encontrada")
    hoy = fecha_referencia_desde_entorno()
    if cuerpo.canal == "interno":
        return crear_ficha_colaborador(talento, cuerpo.persona_id, hoy)
    return crear_ficha(repositorio, cuerpo.persona_id, hoy)


class PeticionConCodigo(PeticionSesion):
    codigo_acceso: Codigo | None = None


def mensaje_permitido(
    cuerpo: PeticionConCodigo, peticion: Request, conninfo: Conninfo, modo: Modo, limite: Limite
) -> Restantes | None:
    """Cuenta el mensaje. `None` en local, sin topes. Si no se permite, `SinAcceso`."""
    if modo == "local":
        return None
    if modo == "off":
        raise SinAcceso("apagado")
    codigo = cuerpo.codigo_acceso.get_secret_value() if cuerpo.codigo_acceso else ""
    _revisar(peticion, conninfo, codigo, limite)
    return gastar_mensaje(conninfo, codigo, cuerpo.session_id)


MensajePermitido = Annotated[Restantes | None, Depends(mensaje_permitido)]


async def responder_sin_acceso(_: Request, error: Exception) -> Response:
    """`/chat` lo dice con un evento, como la falta de cupo del modelo."""
    assert isinstance(error, SinAcceso)
    return Response(
        eventos.sin_cupo(error.motivo),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store"},
    )
