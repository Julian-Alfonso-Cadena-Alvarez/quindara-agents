"""Eventos SSE de `contracts/api.md`, ya codificados. Son los mismos que guardan las grabaciones."""

from __future__ import annotations

import json
from collections.abc import Mapping, Sequence
from dataclasses import asdict
from typing import Literal

from quindara.acceso import Motivo
from quindara.agents.comun import Fuente
from quindara.interagent import PasoConsulta
from quindara.tools.resumen import PendienteDeAprobacion


def _evento(nombre: str, datos: Mapping[str, object]) -> bytes:
    """Bloque SSE. El JSON va en una línea: sus saltos salen escapados y no parten el evento."""
    linea = json.dumps(datos, ensure_ascii=False)
    # "replace": un sustituto suelto en el texto del modelo no se puede codificar en UTF-8.
    return f"event: {nombre}\ndata: {linea}\n\n".encode("utf-8", "replace")


def agente_activo(agente: str) -> bytes:
    return _evento("agente_activo", {"agente": agente})


def enrutamiento(opciones: Sequence[str], elegido: str | None, motivo: str) -> bytes:
    """`elegido` es `None` si ningún agente atiende el tema."""
    return _evento(
        "enrutamiento", {"opciones": list(opciones), "elegido": elegido, "motivo": motivo}
    )


def herramienta(
    agente: str,
    nombre: str,
    argumentos_sin_pii: Mapping[str, object],
    resultado_resumido: str,
    creditos: Sequence[int] = (),
    datos: Mapping[str, object] | None = None,
) -> bytes:
    """`creditos` y `datos`, sacados del resultado, solo van si los hay."""
    campos: dict[str, object] = {
        "agente": agente,
        "nombre": nombre,
        "argumentos_sin_pii": argumentos_sin_pii,
        "resultado_resumido": resultado_resumido,
    }
    if creditos:
        campos["creditos"] = list(creditos)
    if datos:
        campos["datos"] = datos
    return _evento("herramienta", campos)


def consulta_agente(consulta: PasoConsulta) -> bytes:
    return _evento("consulta_agente", asdict(consulta))


def pendiente_aprobacion(pendiente: PendienteDeAprobacion) -> bytes:
    return _evento("pendiente_aprobacion", pendiente.model_dump())


def respuesta(
    texto: str,
    fuentes: Sequence[Fuente] = (),
    bloqueo: Literal["entrada", "salida"] | None = None,
    *,
    fallo: bool = False,
) -> bytes:
    """`fuentes` solo va si hay alguna. `bloqueo`: el filtro que cambió la respuesta por `texto`.

    `fallo`: `texto` es la disculpa por un error interno.
    """
    datos: dict[str, object] = {"texto": texto}
    if bloqueo:
        datos["bloqueo"] = bloqueo
    if fallo:
        datos["fallo"] = True
    if fuentes:
        datos["fuentes"] = [asdict(fuente) for fuente in fuentes]
    return _evento("respuesta", datos)


def sin_cupo(motivo: Motivo | Literal["proveedor"]) -> bytes:
    return _evento("sin_cupo", {"motivo": motivo})
