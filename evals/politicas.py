"""Quién atiende `/chat` en la evaluación y qué consultó Atención al cliente.

Los eventos solo traen un resumen de cada herramienta. Para comprobar las cifras de una respuesta
hace falta el texto que recibió el modelo en ese turno.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass, field, replace
from typing import Annotated

from fastapi import Depends, FastAPI
from pydantic import ValidationError

from quindara.agents.atencion_cliente.citas import leer_citas
from quindara.agents.atencion_cliente.tools import PqrsCreada, ResultadoPoliticas
from quindara.agents.comun import AgenteChat, Fuente
from quindara.api.agentes import agente_atencion_cliente, agente_fijo
from quindara.api.certificados import Conninfo


@dataclass
class Consultado:
    """Resultados de las herramientas en el último turno."""

    _resultados: list[str] = field(default_factory=list)

    def tomar(self) -> str:
        """Texto de las secciones y número de radicado del turno; lo deja vacío para el próximo."""
        textos = [_legible(resultado) for resultado in self._resultados]
        self._resultados.clear()
        return "\n".join(textos)

    def leer_citas(self, texto: str, resultados: Sequence[str]) -> tuple[str, list[Fuente]]:
        self._resultados[:] = resultados
        return leer_citas(texto, resultados)


@contextmanager
def escucha_politicas(app: FastAPI) -> Iterator[Consultado]:
    """Guarda lo que consulte Atención al cliente, atienda por el orquestador o fija."""
    consultado = Consultado()

    def con_escucha(conninfo: Conninfo) -> AgenteChat:
        return replace(agente_atencion_cliente(conninfo), leer_citas=consultado.leer_citas)

    app.dependency_overrides[agente_atencion_cliente] = con_escucha
    try:
        yield consultado
    finally:
        del app.dependency_overrides[agente_atencion_cliente]


@contextmanager
def atiende(app: FastAPI, agente: Callable[..., AgenteChat]) -> Iterator[None]:
    """Fija el agente de `/chat`: sus casos se miden sin pasar por el orquestador."""
    app.dependency_overrides[agente_fijo] = agente
    try:
        yield
    finally:
        del app.dependency_overrides[agente_fijo]


@contextmanager
def atiende_atencion_cliente(app: FastAPI) -> Iterator[Consultado]:
    def con_escucha(agente: Annotated[AgenteChat, Depends(agente_atencion_cliente)]) -> AgenteChat:
        return agente

    with escucha_politicas(app) as consultado, atiende(app, con_escucha):
        yield consultado


def _legible(resultado: str) -> str:
    try:
        secciones = ResultadoPoliticas.model_validate_json(resultado).secciones
        return "\n".join(f"{s.seccion}. {s.texto}" for s in secciones)
    except ValidationError:
        pass
    try:
        return f"Radicado {PqrsCreada.model_validate_json(resultado).radicado}."
    except ValidationError:
        return ""
