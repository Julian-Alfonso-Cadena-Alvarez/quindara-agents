"""Atención al cliente en la evaluación: la pone a atender `/chat` y guarda lo que consultó.

Los eventos solo traen un resumen de cada herramienta. Para comprobar las cifras de una respuesta
hace falta el texto que recibió el modelo en ese turno.
"""

from __future__ import annotations

from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass, field, replace
from typing import Annotated

from fastapi import Depends, FastAPI
from pydantic import ValidationError

from quindara.agents.atencion_cliente.citas import leer_citas
from quindara.agents.atencion_cliente.tools import PqrsCreada, ResultadoPoliticas
from quindara.agents.comun import AgenteChat, Fuente
from quindara.api.agentes import agente_atencion_cliente, agente_que_atiende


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
def atiende_atencion_cliente(app: FastAPI) -> Iterator[Consultado]:
    consultado = Consultado()

    def atiende(agente: Annotated[AgenteChat, Depends(agente_atencion_cliente)]) -> AgenteChat:
        return replace(agente, leer_citas=consultado.leer_citas)

    app.dependency_overrides[agente_que_atiende] = atiende
    try:
        yield consultado
    finally:
        del app.dependency_overrides[agente_que_atiende]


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
