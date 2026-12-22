"""Acceso al modelo. Los agentes solo dependen de `crear_cliente`."""

from quindara.llm.fabrica import ClienteChat, crear_cliente
from quindara.llm.falso import GuionAgotado, LlamadaHerramienta, ModeloFalso, Peticion

__all__ = [
    "ClienteChat",
    "GuionAgotado",
    "LlamadaHerramienta",
    "ModeloFalso",
    "Peticion",
    "crear_cliente",
]
