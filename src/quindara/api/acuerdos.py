"""El acuerdo que se pidió en una conversación: verlo y, en el rol de asesor, decidirlo.

En la demo quien conversa toma también el rol de asesor. La identidad llega en `X-Session-Id`: solo
se ve y se decide lo que pidió esa conversación. El agente no tiene cómo aprobar.
"""

from __future__ import annotations

import logging
from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict

from quindara.agents.cobranza.politica import DIAS_MORA_MAXIMO
from quindara.agents.estado_cuenta.calculos import Dinero, dinero, situacion
from quindara.api.agentes import repositorio_cobranza
from quindara.api.certificados import repositorio_cuenta, sesion_de_cabecera
from quindara.config import fecha_referencia_desde_entorno
from quindara.sesion import Sesion
from quindara.tools.cobranza import Acuerdo, EstadoAcuerdo, RepositorioCobranza
from quindara.tools.cuenta import RepositorioCuenta

ASESOR = "Visitante de la demo, como asesor"

router = APIRouter()

_log = logging.getLogger(__name__)

SesionDeCliente = Annotated[Sesion, Depends(sesion_de_cabecera)]
Cobranza = Annotated[RepositorioCobranza, Depends(repositorio_cobranza)]
Cuenta = Annotated[RepositorioCuenta, Depends(repositorio_cuenta)]
Hoy = Annotated[date, Depends(fecha_referencia_desde_entorno)]


class PeticionDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["aprobar", "rechazar"]


class AcuerdoPedido(BaseModel):
    """Lo que necesita ver quien decide."""

    id: int
    credito_id: int
    producto: str
    valor_vencido: Dinero
    dias_mora: int
    dias_mora_maximo: int = DIAS_MORA_MAXIMO
    cuotas_propuestas: int
    valor_cuota: Dinero
    estado: EstadoAcuerdo


def _no_encontrado() -> HTTPException:
    """La misma respuesta para uno ajeno y uno que no existe."""
    return HTTPException(status.HTTP_404_NOT_FOUND, "Acuerdo no encontrado")


def _mostrar(
    acuerdo: Acuerdo, sesion: Sesion, cuenta: RepositorioCuenta, hoy: date
) -> AcuerdoPedido:
    credito = next(
        (c for c in cuenta.creditos(sesion.persona_id) if c.id == acuerdo.credito_id), None
    )
    if credito is None:
        raise _no_encontrado()
    actual = situacion(credito, hoy)
    return AcuerdoPedido(
        id=acuerdo.id,
        credito_id=acuerdo.credito_id,
        producto=actual.producto,
        valor_vencido=actual.valor_vencido,
        dias_mora=actual.dias_mora,
        cuotas_propuestas=acuerdo.cuotas,
        valor_cuota=dinero(acuerdo.valor_cuota),
        estado=acuerdo.estado,
    )


# `def` y no `async def`: psycopg bloquea, y así FastAPI las corre en un hilo aparte.
@router.get("/acuerdos/{acuerdo_id}")
def ver_acuerdo(
    acuerdo_id: int, sesion: SesionDeCliente, cobranza: Cobranza, cuenta: Cuenta, hoy: Hoy
) -> AcuerdoPedido:
    try:
        acuerdo = cobranza.pedido(sesion, acuerdo_id)
    except LookupError:
        raise _no_encontrado() from None
    return _mostrar(acuerdo, sesion, cuenta, hoy)


@router.post("/acuerdos/{acuerdo_id}/aprobar")
def decidir_acuerdo(
    acuerdo_id: int,
    cuerpo: PeticionDecision,
    sesion: SesionDeCliente,
    cobranza: Cobranza,
    cuenta: Cuenta,
    hoy: Hoy,
) -> AcuerdoPedido:
    """409 si ya se decidió: una decisión no se cambia."""
    estado: Literal["aprobado", "rechazado"] = (
        "aprobado" if cuerpo.decision == "aprobar" else "rechazado"
    )
    try:
        acuerdo = cobranza.decidir(sesion, acuerdo_id, estado, ASESOR)
    except LookupError:
        raise _no_encontrado() from None
    if acuerdo is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Ese acuerdo ya no está pendiente")
    _log.info("acuerdo=%d estado=%s", acuerdo.id, acuerdo.estado)
    return _mostrar(acuerdo, sesion, cuenta, hoy)
