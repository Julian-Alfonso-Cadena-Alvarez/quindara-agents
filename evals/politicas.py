"""Quién atiende `/chat` en la evaluación y qué consultó, si responde con documentos.

Los eventos solo traen un resumen de cada herramienta. Para comprobar las cifras de una respuesta
hace falta el texto que recibió el modelo en ese turno.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass, field, replace
from typing import Annotated

from fastapi import Depends, FastAPI
from pydantic import TypeAdapter, ValidationError

from quindara.agents.atencion_cliente.tools import PqrsCreada
from quindara.agents.citas import ResultadoPoliticas, leer_citas
from quindara.agents.comun import AgenteChat, Fuente
from quindara.agents.talento_humano.tools import DesprendibleNoEncontrado, SolicitudNoCreada
from quindara.api.agentes import agente_atencion_cliente, agente_fijo, agente_talento_humano
from quindara.api.certificados import Conninfo


@dataclass
class Consultado:
    """Lo que devolvieron las herramientas en el último turno, en texto."""

    _textos: list[str] = field(default_factory=list)

    def tomar(self) -> str:
        """Secciones del turno y lo demás que lee cada agente; lo deja vacío para el próximo."""
        texto = "\n".join(self._textos)
        self._textos.clear()
        return texto

    def escuchar(self, agente: AgenteChat, legible: Callable[[str], str]) -> AgenteChat:
        """El mismo agente, que además deja aquí sus resultados pasados por `legible`."""

        def leer(texto: str, resultados: Sequence[str]) -> tuple[str, list[Fuente]]:
            self._textos[:] = map(legible, resultados)
            return leer_citas(texto, resultados)

        return replace(agente, leer_citas=leer)


@contextmanager
def escucha_consultas(app: FastAPI) -> Iterator[Consultado]:
    """Guarda lo que consulten Atención al cliente y Talento Humano, atiendan por el orquestador o
    fijos."""
    consultado = Consultado()

    def atencion(conninfo: Conninfo) -> AgenteChat:
        return consultado.escuchar(agente_atencion_cliente(conninfo), _de_atencion)

    def talento(conninfo: Conninfo) -> AgenteChat:
        return consultado.escuchar(agente_talento_humano(conninfo), _de_talento)

    app.dependency_overrides[agente_atencion_cliente] = atencion
    app.dependency_overrides[agente_talento_humano] = talento
    try:
        yield consultado
    finally:
        del app.dependency_overrides[agente_atencion_cliente]
        del app.dependency_overrides[agente_talento_humano]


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

    with escucha_consultas(app) as consultado, atiende(app, con_escucha):
        yield consultado


@contextmanager
def atiende_talento_humano(app: FastAPI) -> Iterator[Consultado]:
    def con_escucha(agente: Annotated[AgenteChat, Depends(agente_talento_humano)]) -> AgenteChat:
        return agente

    with escucha_consultas(app) as consultado, atiende(app, con_escucha):
        yield consultado


def _secciones(resultado: str) -> str | None:
    """`None` si no es el resultado de una búsqueda."""
    try:
        secciones = ResultadoPoliticas.model_validate_json(resultado).secciones
    except ValidationError:
        return None
    return "\n".join(f"{s.seccion}. {s.texto}" for s in secciones)


def _de_atencion(resultado: str) -> str:
    """Las secciones o el número de radicado."""
    if (secciones := _secciones(resultado)) is not None:
        return secciones
    try:
        return f"Radicado {PqrsCreada.model_validate_json(resultado).radicado}."
    except ValidationError:
        return ""


_NO_SE_PUDO: TypeAdapter[SolicitudNoCreada | DesprendibleNoEncontrado] = TypeAdapter(
    SolicitudNoCreada | DesprendibleNoEncontrado
)


def _de_talento(resultado: str) -> str:
    """Las secciones o por qué no se pudo, que lo escribe el código. Lo demás que devuelven sus
    herramientas son datos de la persona, y esos se leen de la base."""
    if (secciones := _secciones(resultado)) is not None:
        return secciones
    try:
        return _NO_SE_PUDO.validate_json(resultado).mensaje
    except ValidationError:
        return ""
