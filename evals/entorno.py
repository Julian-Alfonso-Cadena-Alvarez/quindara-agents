"""Lo que comparten los scripts que corren contra el modelo configurado y la base local."""

from __future__ import annotations

import io
import logging
import sys
from datetime import date

from generator.base import mora_de_personajes
from generator.personajes import CREDITOS_PERSONAJES
from quindara.config import hoy
from quindara.privacidad import configurar_logging

# Un turno con herramienta son dos llamadas al modelo o más, y la capa gratis limita las llamadas
# por minuto. El límite de cada proyecto se ve en Google AI Studio.
PAUSA_S = 20.0


def preparar_consola() -> None:
    """UTF-8 aunque se redirija en Windows, y los avisos y errores de la app con enmascarado."""
    for salida in (sys.stdout, sys.stderr):
        if isinstance(salida, io.TextIOWrapper):
            salida.reconfigure(encoding="utf-8")
    configurar_logging(logging.WARNING)


def avisos_de_datos(conninfo: str, fecha: date) -> list[str]:
    """Avisa si los datos no se generaron para hoy; `fecha` es la que usan las herramientas."""
    avisos = []
    if fecha != hoy():
        avisos.append(f"FECHA_REFERENCIA={fecha} no es la fecha de hoy ({hoy()}).")
    mora = mora_de_personajes(conninfo, fecha)
    if any(mora.get(c.cliente_id) != c.dias_mora for c in CREDITOS_PERSONAJES):
        avisos.append(
            f"Los datos no se generaron para {fecha}: la mora de los personajes ya no es la "
            "original. Regenéralos con `make seed`."
        )
    return avisos
