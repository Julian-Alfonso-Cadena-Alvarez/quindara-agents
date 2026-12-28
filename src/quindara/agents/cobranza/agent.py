"""Agente de Cobranza: prompt y herramientas, con la de consultar a Estado de cuenta."""

from __future__ import annotations

from importlib.resources import files
from typing import Any

from agent_framework import Agent

from quindara.agents.cobranza.tools import crear_herramientas
from quindara.agents.comun import agente_con_topes
from quindara.interagent import herramientas_de_consulta
from quindara.llm import ClienteChat
from quindara.tools.cobranza import RepositorioCobranza
from quindara.tools.cuenta import RepositorioCuenta

NOMBRE = "cobranza"
PROMPT = files(__package__).joinpath("prompt.md").read_text(encoding="utf-8")


def crear_agente(
    cliente: ClienteChat, cuenta: RepositorioCuenta, cobranza: RepositorioCobranza
) -> Agent[Any]:
    """Agente para un solo turno, igual que `cliente`."""
    herramientas = [*crear_herramientas(cuenta, cobranza), *herramientas_de_consulta(NOMBRE)]
    return agente_con_topes(cliente, NOMBRE, PROMPT, herramientas)
