"""`POST /acuerdos/{id}/aprobar`: un asesor aprueba o rechaza un acuerdo pendiente.

Falta decidir cómo se identifica un asesor (T029). Mientras tanto `asesor_de_peticion` rechaza a
todos: la ruta existe y está probada, pero nadie puede aprobar nada desde fuera.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict

from quindara.agents.estado_cuenta.calculos import Dinero, dinero
from quindara.api.agentes import repositorio_cobranza
from quindara.tools.cobranza import EstadoAcuerdo, RepositorioCobranza

router = APIRouter()

_log = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class Asesor:
    """Quien decide. Sale de su sesión, nunca del cuerpo de la petición."""

    nombre: str


def asesor_de_peticion() -> Asesor:
    raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo un asesor puede decidir sobre un acuerdo")


class PeticionDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["aprobar", "rechazar"]


class AcuerdoDecidido(BaseModel):
    id: int
    credito_id: int
    cuotas_propuestas: int
    valor_cuota: Dinero
    estado: EstadoAcuerdo


# `def` y no `async def`: psycopg bloquea, y así FastAPI la corre en un hilo aparte.
@router.post("/acuerdos/{acuerdo_id}/aprobar")
def decidir_acuerdo(
    acuerdo_id: int,
    cuerpo: PeticionDecision,
    asesor: Annotated[Asesor, Depends(asesor_de_peticion)],
    repositorio: Annotated[RepositorioCobranza, Depends(repositorio_cobranza)],
) -> AcuerdoDecidido:
    """404 si no existe y 409 si ya se decidió: una decisión no se cambia."""
    estado: Literal["aprobado", "rechazado"] = (
        "aprobado" if cuerpo.decision == "aprobar" else "rechazado"
    )
    try:
        acuerdo = repositorio.decidir(acuerdo_id, estado, asesor.nombre)
    except LookupError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Acuerdo no encontrado") from None
    if acuerdo is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Ese acuerdo ya no está pendiente")
    _log.info("acuerdo=%d estado=%s", acuerdo.id, acuerdo.estado)
    return AcuerdoDecidido(
        id=acuerdo.id,
        credito_id=acuerdo.credito_id,
        cuotas_propuestas=acuerdo.cuotas,
        valor_cuota=dinero(acuerdo.valor_cuota),
        estado=acuerdo.estado,
    )
