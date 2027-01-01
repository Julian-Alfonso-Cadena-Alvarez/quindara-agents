"""Aplicación FastAPI. Arranque: `uv run uvicorn quindara.api.app:app --port 8000`."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.middleware.body_limit import RequestBodyLimitMiddleware

from quindara.acceso import ModoEnVivo, SinAcceso
from quindara.api import acceso, acuerdos, certificados, chat, vacaciones
from quindara.privacidad import configurar_logging

ORIGENES = [
    "https://quindara-agents.pages.dev",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
# Deja pasar los 2.000 caracteres del guardrail aunque lleguen escapados (`\uXXXX\uXXXX`).
MAX_CUERPO = 32 * 1024


@asynccontextmanager
async def _al_arrancar(_: FastAPI) -> AsyncIterator[None]:
    # Aquí y no al importar: uvicorn ya instaló sus handlers y el enmascarado los cubre.
    configurar_logging()
    yield


app = FastAPI(title="Quindara Agents", lifespan=_al_arrancar)
app.add_middleware(RequestBodyLimitMiddleware, max_body_size=MAX_CUERPO)
# El último agregado es el más externo: así también el 413 lleva las cabeceras de CORS.
app.add_middleware(
    CORSMiddleware,
    allow_origins=ORIGENES,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-Session-Id"],
    expose_headers=["Content-Disposition", *chat.CABECERAS_RESTANTES],
)
app.include_router(acceso.router)
app.include_router(chat.router)
app.include_router(certificados.router)
app.include_router(acuerdos.router)
app.include_router(vacaciones.router)
app.add_exception_handler(SinAcceso, acceso.responder_sin_acceso)


@app.exception_handler(RequestValidationError)
async def _error_de_validacion(_: Request, error: RequestValidationError) -> JSONResponse:
    """422 de FastAPI sin `input` ni `ctx`, que devuelven lo enviado (a veces, el cuerpo entero)."""
    detalle = [{clave: e[clave] for clave in ("type", "loc", "msg")} for e in error.errors()]
    return JSONResponse({"detail": detalle}, status.HTTP_422_UNPROCESSABLE_CONTENT)


class Salud(BaseModel):
    estado: str = "ok"
    modo_en_vivo: ModoEnVivo


@app.get("/health")
async def health(modo: acceso.Modo) -> Salud:
    """No toca la base: la página la llama para despertar el servicio."""
    return Salud(modo_en_vivo=modo)
