"""Agente de Atención al cliente: prompt y herramientas."""

from __future__ import annotations

from importlib.resources import files
from typing import Any

from agent_framework import Agent

from quindara.agents.atencion_cliente.tools import crear_herramientas
from quindara.agents.comun import agente_con_topes
from quindara.llm import ClienteChat
from quindara.llm.embeddings import Vectorizador, vectorizar
from quindara.tools.atencion import RepositorioAtencion

NOMBRE = "atencion_cliente"
PROMPT = files(__package__).joinpath("prompt.md").read_text(encoding="utf-8")


def crear_agente(
    cliente: ClienteChat,
    repositorio: RepositorioAtencion,
    vectorizador: Vectorizador = vectorizar,
) -> Agent[Any]:
    """Agente para un solo turno, igual que `cliente`."""
    herramientas = crear_herramientas(repositorio, vectorizador)
    return agente_con_topes(cliente, NOMBRE, PROMPT, herramientas)
