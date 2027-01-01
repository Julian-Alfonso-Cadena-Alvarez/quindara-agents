"""Descarga del certificado de deuda. No se guarda: se genera en cada petición.

La identidad llega en la cabecera `X-Session-Id` y nunca en la URL, que queda en logs e historial.
"""

from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Response, status
from pydantic import AfterValidator

from quindara.agents.estado_cuenta.calculos import situacion
from quindara.agents.estado_cuenta.certificado import DatosCertificado, generar_pdf
from quindara.config import fecha_referencia_desde_entorno
from quindara.db.migrate import obtener_database_url
from quindara.sesion import Sesion, SesionRechazada, buscar_sesion, normalizar_session_id
from quindara.tools.cuenta import RepositorioCuenta, RepositorioCuentaPostgres
from quindara.tools.talento import RepositorioTalento, RepositorioTalentoPostgres

router = APIRouter()

Conninfo = Annotated[str, Depends(obtener_database_url)]


def repositorio_cuenta(conninfo: Conninfo) -> RepositorioCuenta:
    return RepositorioCuentaPostgres(conninfo)


def repositorio_talento(conninfo: Conninfo) -> RepositorioTalento:
    return RepositorioTalentoPostgres(conninfo)


# `def` y no `async def`, aquí y en la ruta: psycopg bloquea y FastAPI las corre en un hilo aparte.
def sesion_de_cabecera(
    x_session_id: Annotated[str, Header(), AfterValidator(normalizar_session_id)],
    conninfo: Conninfo,
) -> Sesion:
    """Sesión ya abierta en el canal de clientes. 403 con el mismo cuerpo para todo rechazo."""
    return _sesion_del_canal("clientes", x_session_id, conninfo)


def sesion_interna_de_cabecera(
    x_session_id: Annotated[str, Header(), AfterValidator(normalizar_session_id)],
    conninfo: Conninfo,
) -> Sesion:
    """Como `sesion_de_cabecera`, en el canal interno."""
    return _sesion_del_canal("interno", x_session_id, conninfo)


def _sesion_del_canal(canal: str, session_id: str, conninfo: str) -> Sesion:
    try:
        sesion = buscar_sesion(conninfo, session_id)
        if sesion.canal != canal:
            raise SesionRechazada
    except SesionRechazada as error:
        raise HTTPException(status.HTTP_403_FORBIDDEN, str(error)) from None
    return sesion


@router.get("/certificados/{credito_id}", response_class=Response)
def descargar_certificado(
    credito_id: int,
    sesion: Annotated[Sesion, Depends(sesion_de_cabecera)],
    repositorio: Annotated[RepositorioCuenta, Depends(repositorio_cuenta)],
    hoy: Annotated[date, Depends(fecha_referencia_desde_entorno)],
) -> Response:
    """PDF del crédito. 404 igual para un crédito ajeno y uno inexistente."""
    creditos = repositorio.creditos(sesion.persona_id)
    credito = next((c for c in creditos if c.id == credito_id), None)
    titular = repositorio.titular(sesion.persona_id)
    if credito is None or titular is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Certificado no encontrado")
    pdf = generar_pdf(DatosCertificado(titular, situacion(credito, hoy), hoy))
    return Response(
        pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="certificado-deuda-{credito.id}.pdf"',
            "Cache-Control": "no-store",
        },
    )
