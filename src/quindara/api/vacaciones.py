"""La solicitud de vacaciones de una conversación: verla y, en el rol del jefe, decidirla.

En la demo quien conversa como la colaboradora toma también el rol de su jefe. La identidad llega en
`X-Session-Id`: solo se ve y se decide lo que pidió esa conversación. El agente no tiene cómo
aprobar.
"""

from __future__ import annotations

import logging
from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict

from quindara.agents.talento_humano.reglas import (
    dias_pendientes,
    dias_que_puede_pedir,
    formato_dias,
)
from quindara.api.agentes import repositorio_talento
from quindara.api.certificados import sesion_interna_de_cabecera
from quindara.sesion import Sesion
from quindara.tools.talento import EstadoSolicitud, RepositorioTalento, Solicitud, Vacaciones

JEFE = "Visitante de la demo, como jefe"

router = APIRouter()

_log = logging.getLogger(__name__)

SesionInterna = Annotated[Sesion, Depends(sesion_interna_de_cabecera)]
Talento = Annotated[RepositorioTalento, Depends(repositorio_talento)]


class PeticionDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["aprobar", "rechazar"]


class Saldo(BaseModel):
    """Los días de esta conversación, como texto: `12` o `12,5`."""

    disponibles: str
    aprobados: str
    pendientes: str
    puede_pedir: str


class SolicitudPedida(BaseModel):
    """Lo que necesita ver quien decide."""

    id: int
    desde: date
    hasta: date
    dias_habiles: str
    estado: EstadoSolicitud
    si_se_aprueba: str | None  # los disponibles que quedarían; solo si está pendiente
    saldo: Saldo


def _no_encontrada() -> HTTPException:
    """La misma respuesta para una ajena y una que no existe."""
    return HTTPException(status.HTTP_404_NOT_FOUND, "Solicitud no encontrada")


def _mostrar(solicitud: Solicitud, vacaciones: Vacaciones) -> SolicitudPedida:
    quedarian = vacaciones.dias_disponibles - solicitud.dias
    return SolicitudPedida(
        id=solicitud.id,
        desde=solicitud.desde,
        hasta=solicitud.hasta,
        dias_habiles=formato_dias(solicitud.dias),
        estado=solicitud.estado,
        si_se_aprueba=formato_dias(quedarian) if solicitud.estado == "pendiente" else None,
        saldo=Saldo(
            disponibles=formato_dias(vacaciones.dias_disponibles),
            aprobados=formato_dias(vacaciones.dias_aprobados),
            pendientes=formato_dias(dias_pendientes(vacaciones)),
            puede_pedir=formato_dias(dias_que_puede_pedir(vacaciones)),
        ),
    )


# `def` y no `async def`: psycopg bloquea, y así FastAPI las corre en un hilo aparte.
@router.get("/vacaciones/{solicitud_id}")
def ver_solicitud(solicitud_id: int, sesion: SesionInterna, talento: Talento) -> SolicitudPedida:
    try:
        solicitud, vacaciones = talento.solicitud(sesion, solicitud_id)
    except LookupError:
        raise _no_encontrada() from None
    return _mostrar(solicitud, vacaciones)


@router.post("/vacaciones/{solicitud_id}/aprobar")
def decidir_solicitud(
    solicitud_id: int, cuerpo: PeticionDecision, sesion: SesionInterna, talento: Talento
) -> SolicitudPedida:
    """409 si ya se decidió: una decisión no se cambia."""
    estado: Literal["aprobada", "rechazada"] = (
        "aprobada" if cuerpo.decision == "aprobar" else "rechazada"
    )
    try:
        decidida = talento.decidir(sesion, solicitud_id, estado, JEFE)
    except LookupError:
        raise _no_encontrada() from None
    if decidida is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Esa solicitud ya no está pendiente")
    solicitud, vacaciones = decidida
    _log.info("solicitud=%d estado=%s", solicitud.id, solicitud.estado)
    return _mostrar(solicitud, vacaciones)
