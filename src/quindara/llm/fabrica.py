"""Fábrica del cliente de chat según la configuración."""

from __future__ import annotations

from typing import Any

from agent_framework import BaseChatClient

from quindara.config import ConfigLLM, cargar_config_llm
from quindara.llm.compatible import crear_cliente_compatible
from quindara.llm.falso import ModeloFalso

# Interfaz común: el cliente de chat de Agent Framework (`get_response` y `close`).
type ClienteChat = BaseChatClient[Any]


def crear_cliente(config: ConfigLLM | None = None) -> ClienteChat:
    """Cliente del proveedor configurado; sin `config`, la lee del entorno."""
    config = cargar_config_llm() if config is None else config
    if config.proveedor == "falso":
        return ModeloFalso()
    return crear_cliente_compatible(config)
