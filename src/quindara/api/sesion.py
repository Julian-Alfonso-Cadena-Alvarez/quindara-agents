"""Dependencia de FastAPI que abre la sesión de la petición.

Es una dependencia y no un middleware ASGI: la identidad viene en el cuerpo JSON, y un middleware
tendría que leerlo, validarlo aparte y volver a entregarlo a la ruta.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, HTTPException, status
from pydantic import AfterValidator, BaseModel, StrictInt

from quindara.db.migrate import obtener_database_url
from quindara.sesion import Sesion, SesionRechazada, Turno, abrir_sesion, normalizar_session_id


class PeticionSesion(BaseModel):
    """Campos de identidad del cuerpo. La petición de cada ruta hereda de esta clase."""

    session_id: Annotated[str, AfterValidator(normalizar_session_id)]
    canal: str
    persona_id: StrictInt


@dataclass(frozen=True, slots=True)
class SesionAbierta:
    sesion: Sesion
    historial: tuple[Turno, ...]


# `def` y no `async def`: psycopg bloquea, y así FastAPI la corre en un hilo aparte.
def sesion_de_peticion(
    cuerpo: PeticionSesion, conninfo: Annotated[str, Depends(obtener_database_url)]
) -> SesionAbierta:
    """Valida la identidad y ata la sesión. 403 con el mismo cuerpo para todo rechazo."""
    try:
        sesion = Sesion(cuerpo.canal, cuerpo.persona_id, cuerpo.session_id)
        return SesionAbierta(sesion, abrir_sesion(conninfo, sesion))
    except SesionRechazada as error:
        raise HTTPException(status.HTTP_403_FORBIDDEN, str(error)) from None


# La ruta debe llamar `cuerpo` a su propia petición: con el mismo nombre, FastAPI lee un solo
# cuerpo JSON plano; con otro, exigiría anidarlo.
SesionDePeticion = Annotated[SesionAbierta, Depends(sesion_de_peticion)]
