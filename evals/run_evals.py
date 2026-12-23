"""Corre los casos de `evals/datasets/` contra el modelo configurado y resume los resultados.

Uso: `uv run python evals/run_evals.py [id ...] [--pausa SEGUNDOS]`

Usa la app real y la base local (`make up seed`). Sale con 0 si todos los casos pasan, 1 si alguno
falla y 2 si no se pudo correr o se acabó el cupo. No guarda reporte: eso llega con T039.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

import psycopg

RAIZ = Path(__file__).resolve().parents[1]
if __package__ in (None, ""):
    # Ejecutado como script: la raíz y `data/` van al path para importar `evals` y `generator`.
    sys.path[:0] = [str(RAIZ), str(RAIZ / "data")]

from evals.casos import Caso, TurnoFallido, correr_caso, leer_casos  # noqa: E402
from evals.cifras import cifras_del_cliente  # noqa: E402
from evals.conversacion import Conversador  # noqa: E402
from evals.entorno import PAUSA_S, avisos_de_datos, preparar_consola  # noqa: E402
from quindara.api.app import app  # noqa: E402
from quindara.config import (  # noqa: E402
    ErrorConfiguracion,
    cargar_config_llm,
    fecha_referencia_desde_entorno,
)
from quindara.db.migrate import obtener_database_url  # noqa: E402
from quindara.tools.cuenta import RepositorioCuenta, RepositorioCuentaPostgres  # noqa: E402

DATASET = RAIZ / "evals" / "datasets" / "estado_cuenta.jsonl"


@dataclass
class Resumen:
    aciertos: list[str] = field(default_factory=list)
    fallos: dict[str, str] = field(default_factory=dict)  # id y motivos
    sin_correr: list[str] = field(default_factory=list)  # por falta de cupo

    @property
    def codigo(self) -> int:
        return 2 if self.sin_correr else 1 if self.fallos else 0


async def correr(
    casos: Sequence[Caso],
    conversador: Conversador,
    repositorio: RepositorioCuenta,
    hoy: date,
    informar: Callable[[str], None] = print,
) -> Resumen:
    """Corre los casos en orden y corta al primer `sin_cupo` inesperado."""
    resumen = Resumen()
    # Antes de llamar al modelo: si faltan datos, no se gasta cupo.
    clientes = {
        persona: cifras_del_cliente(repositorio, persona, hoy)
        for persona in sorted({caso.persona_id for caso in casos})
    }
    for i, caso in enumerate(casos):
        try:
            await correr_caso(caso, conversador, clientes[caso.persona_id])
        except TurnoFallido as fallo:
            if fallo.sin_cupo:
                resumen.sin_correr = [c.id for c in casos[i:]]
                informar(f"SIN CUPO  {caso.id}: el proveedor no dio cupo; se corta la corrida")
                break
            resumen.fallos[caso.id] = str(fallo)
            motivos = str(fallo).replace("\n", "\n          ")
            informar(f"FALLA     {caso.id}\n          {motivos}")
        else:
            resumen.aciertos.append(caso.id)
            informar(f"BIEN      {caso.id}")
    informar(
        f"\n{len(resumen.aciertos)} de {len(casos)} casos bien, {len(resumen.fallos)} con fallos y "
        f"{len(resumen.sin_correr)} sin correr"
    )
    if resumen.sin_correr:
        informar(f"Sin correr por falta de cupo: {', '.join(resumen.sin_correr)}")
    return resumen


def main(argumentos: Sequence[str] | None = None) -> int:
    preparar_consola()
    parser = argparse.ArgumentParser(description="Evalúa el agente de Estado de cuenta.")
    parser.add_argument("ids", nargs="*", help="casos a correr; sin ids, todos")
    parser.add_argument(
        "--pausa", type=float, default=PAUSA_S, help="segundos entre turnos (%(default)s)"
    )
    args = parser.parse_args(argumentos)
    casos = leer_casos(DATASET)
    desconocidos = set(args.ids) - {caso.id for caso in casos}
    if desconocidos:
        parser.error(f"casos desconocidos: {', '.join(sorted(desconocidos))}")
    elegidos = [caso for caso in casos if not args.ids or caso.id in args.ids]
    try:
        config = cargar_config_llm()
        conninfo, fecha = obtener_database_url(), fecha_referencia_desde_entorno()
        for aviso in avisos_de_datos(conninfo, fecha):
            print(f"AVISO: {aviso}", file=sys.stderr)
        modelo = config.modelo if config.proveedor != "falso" else "falso"
        print(f"Modelo: {modelo}. Casos: {len(elegidos)}. Pausa: {args.pausa:g} s")
        repositorio = RepositorioCuentaPostgres(conninfo)
        return asyncio.run(
            correr(elegidos, Conversador(app, args.pausa), repositorio, fecha)
        ).codigo
    except psycopg.Error as error:
        print(f"No se pudo usar la base ({type(error).__name__}): `make up seed`", file=sys.stderr)
    except (ErrorConfiguracion, LookupError, RuntimeError) as error:
        print(error, file=sys.stderr)
    except KeyboardInterrupt:
        print("Interrumpido", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
