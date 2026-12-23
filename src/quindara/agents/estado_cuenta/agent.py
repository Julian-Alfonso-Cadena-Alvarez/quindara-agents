"""Agente de Estado de cuenta: prompt y herramientas."""

from __future__ import annotations

from importlib.resources import files
from typing import Any

from agent_framework import Agent

from quindara.agents.comun import agente_con_topes
from quindara.agents.estado_cuenta.tools import crear_herramientas
from quindara.llm import ClienteChat
from quindara.tools.cuenta import RepositorioCuenta

NOMBRE = "estado_cuenta"
PROMPT = files(__package__).joinpath("prompt.md").read_text(encoding="utf-8")


def crear_agente(cliente: ClienteChat, repositorio: RepositorioCuenta) -> Agent[Any]:
    """Agente para un solo turno, igual que `cliente`."""
    return agente_con_topes(cliente, NOMBRE, PROMPT, crear_herramientas(repositorio))
