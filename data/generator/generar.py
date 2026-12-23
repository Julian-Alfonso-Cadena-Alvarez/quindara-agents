"""Reinicia y repuebla la base con datos sintéticos de semilla fija.

Uso: `uv run python data/generator/generar.py`

Aplica las migraciones pendientes, vacía las tablas de datos y las vuelve a llenar. Fechas, estados
y días de mora se calculan contra hoy o contra `FECHA_REFERENCIA` (YYYY-MM-DD) si está definida.
Lee DATABASE_URL del entorno o del `.env` de la raíz.
"""

from __future__ import annotations

import io
import sys
from pathlib import Path

if __package__ in (None, ""):
    # Ejecutado como script: `data/` va al path para importar el paquete `generator`.
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from generator.base import (  # noqa: E402
    contar_filas,
    mora_de_personajes,
    poblar,
    vacaciones_de_personajes,
)
from generator.generacion import generar  # noqa: E402
from quindara.config import fecha_referencia_desde_entorno  # noqa: E402
from quindara.db.migrate import obtener_database_url  # noqa: E402
from quindara.personajes import PERSONAJES  # noqa: E402


def main() -> int:
    # UTF-8 también cuando la salida se redirige a un archivo en Windows.
    if isinstance(sys.stdout, io.TextIOWrapper):
        sys.stdout.reconfigure(encoding="utf-8")
    fecha_ref = fecha_referencia_desde_entorno()
    conninfo = obtener_database_url()
    poblar(conninfo, generar(fecha_ref))

    print(f"Fecha de referencia: {fecha_ref.isoformat()}")
    print("Filas por tabla:")
    for tabla, filas in contar_filas(conninfo).items():
        print(f"  {tabla:<24}{filas:>6}")

    mora = mora_de_personajes(conninfo, fecha_ref)
    vacaciones = vacaciones_de_personajes(conninfo)
    print("Personajes:")
    for personaje in PERSONAJES:
        if personaje.canal == "clientes":
            detalle = f"{mora[personaje.persona_id]} días de mora"
        else:
            detalle = f"{vacaciones[personaje.persona_id]} días de vacaciones"
        print(
            f"  {personaje.clave:<24} {personaje.canal}/{personaje.persona_id}  "
            f"{personaje.nombre}: {detalle}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
