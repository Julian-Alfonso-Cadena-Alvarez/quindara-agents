"""Consultas entre agentes: `consultar_<agente>`, quién puede preguntarle a quién y los saltos."""

from quindara.interagent.consultas import (
    MAX_SALTOS,
    PERMISOS,
    ConsultasDelTurno,
    PasoConsulta,
    PasoHerramienta,
    es_consulta,
    fue_consultado,
    herramientas_de_consulta,
)

__all__ = [
    "MAX_SALTOS",
    "PERMISOS",
    "ConsultasDelTurno",
    "PasoConsulta",
    "PasoHerramienta",
    "es_consulta",
    "fue_consultado",
    "herramientas_de_consulta",
]
