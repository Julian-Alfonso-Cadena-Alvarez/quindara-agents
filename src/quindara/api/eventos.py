"""Eventos SSE de `contracts/api.md`, ya codificados. Son los mismos que guardan las grabaciones."""

from __future__ import annotations

import json
from collections.abc import Mapping
from typing import Literal


def _evento(nombre: str, datos: Mapping[str, object]) -> bytes:
    """Bloque SSE. El JSON va en una línea: sus saltos salen escapados y no parten el evento."""
    linea = json.dumps(datos, ensure_ascii=False)
    # "replace": un sustituto suelto en el texto del modelo no se puede codificar en UTF-8.
    return f"event: {nombre}\ndata: {linea}\n\n".encode("utf-8", "replace")


def agente_activo(agente: str) -> bytes:
    return _evento("agente_activo", {"agente": agente})


def herramienta(
    agente: str, nombre: str, argumentos_sin_pii: Mapping[str, object], resultado_resumido: str
) -> bytes:
    return _evento(
        "herramienta",
        {
            "agente": agente,
            "nombre": nombre,
            "argumentos_sin_pii": argumentos_sin_pii,
            "resultado_resumido": resultado_resumido,
        },
    )


def respuesta(texto: str) -> bytes:
    return _evento("respuesta", {"texto": texto})


def sin_cupo(motivo: Literal["codigo_vencido", "tope_diario", "proveedor"]) -> bytes:
    return _evento("sin_cupo", {"motivo": motivo})
