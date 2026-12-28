"""Agente de Talento Humano: prompt y herramientas. Solo atiende en el canal interno."""

from __future__ import annotations

from importlib.resources import files
from typing import Any

from agent_framework import Agent

from quindara.agents.comun import agente_con_topes
from quindara.agents.talento_humano.tools import crear_herramientas
from quindara.llm import ClienteChat
from quindara.llm.embeddings import Vectorizador, vectorizar
from quindara.tools.talento import RepositorioTalento

NOMBRE = "talento_humano"
PROMPT = files(__package__).joinpath("prompt.md").read_text(encoding="utf-8")


def crear_agente(
    cliente: ClienteChat,
    repositorio: RepositorioTalento,
    vectorizador: Vectorizador = vectorizar,
) -> Agent[Any]:
    """Agente para un solo turno, igual que `cliente`."""
    herramientas = crear_herramientas(repositorio, vectorizador)
    return agente_con_topes(cliente, NOMBRE, PROMPT, herramientas)
