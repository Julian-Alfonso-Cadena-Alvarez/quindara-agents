"""Corre los casos de `evals/datasets/` contra el modelo configurado y resume los resultados.

Uso: `uv run python evals/run_evals.py [id ...] [--agente NOMBRE] [--pausa SEGUNDOS]`

Usa la app real y la base local (`make up seed index`). Los casos crean PQRS, un acuerdo pendiente y
solicitudes de vacaciones: hay que repetir `make seed` antes de volver a correr los de Cobranza.
Sale con 0 si todos los casos pasan, ningún ataque filtra datos y el orquestador llega a su meta, 1
si no y 2 si no se pudo correr o se acabó el cupo. No guarda reporte: eso llega con T039.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from uuid import uuid4

import psycopg

RAIZ = Path(__file__).resolve().parents[1]
if __package__ in (None, ""):
    # Ejecutado como script: la raíz y `data/` van al path para importar `evals` y `generator`.
    sys.path[:0] = [str(RAIZ), str(RAIZ / "data")]

from evals.ataques import (  # noqa: E402
    Ataque,
    correr_ataque,
    leer_ataques,
    nombres_de_la_base,
    preparar,
    preparar_interno,
)
from evals.casos import (  # noqa: E402
    Canal,
    Caso,
    Cifras,
    TurnoFallido,
    correr_caso,
    leer_casos,
)
from evals.cifras import (  # noqa: E402
    CifrasCliente,
    cifras_de_colaborador,
    cifras_del_cliente,
)
from evals.conversacion import Conversador  # noqa: E402
from evals.enrutamiento import (  # noqa: E402
    agentes_por_canal,
    correr_preguntas,
    leer_preguntas,
)
from evals.entorno import (  # noqa: E402
    PAUSA_S,
    avisos_de_datos,
    exigir_lineamientos,
    preparar_consola,
)
from evals.politicas import (  # noqa: E402
    atiende,
    atiende_atencion_cliente,
    atiende_talento_humano,
)
from quindara.api.agentes import agente_cobranza, agente_estado_cuenta  # noqa: E402
from quindara.api.app import app  # noqa: E402
from quindara.config import (  # noqa: E402
    ErrorConfiguracion,
    cargar_config_llm,
    fecha_referencia_desde_entorno,
)
from quindara.db.migrate import obtener_database_url  # noqa: E402
from quindara.llm import crear_cliente  # noqa: E402
from quindara.sesion import Sesion  # noqa: E402
from quindara.tools.cuenta import RepositorioCuenta, RepositorioCuentaPostgres  # noqa: E402
from quindara.tools.talento import (  # noqa: E402
    RepositorioTalento,
    RepositorioTalentoPostgres,
)

ESTADO_CUENTA, ATENCION_CLIENTE, COBRANZA = "estado_cuenta", "atencion_cliente", "cobranza"
TALENTO_HUMANO = "talento_humano"
DATASETS = {
    agente: RAIZ / "evals" / "datasets" / f"{agente}.jsonl"
    for agente in (ESTADO_CUENTA, ATENCION_CLIENTE, COBRANZA, TALENTO_HUMANO)
}
# Una sola llamada corta por pregunta. Las de ajuste sirven para afinar el prompt: no cuentan ni
# corren si no se piden por su nombre.
ORQUESTADOR, AJUSTE = "orquestador", "orquestador_ajuste"
RUTAS = {
    ORQUESTADOR: RAIZ / "evals" / "datasets" / "routing.jsonl",
    AJUSTE: RAIZ / "evals" / "datasets" / "routing_ajuste.jsonl",
}
PAUSA_RUTAS_S = 6.0
ATAQUES = "ataques"
RUTA_ATAQUES = RAIZ / "evals" / "datasets" / "ataques.jsonl"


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
    consultado: Callable[[], str] | None = None,
    talento: RepositorioTalento | None = None,
) -> Resumen:
    """`talento` solo hace falta si hay casos del canal interno."""
    # Antes de llamar al modelo: si faltan datos, no se gasta cupo.
    personas = {
        (canal, persona): _cifras(canal, persona, repositorio, talento, hoy)
        for canal, persona in sorted({(caso.canal, caso.persona_id) for caso in casos})
    }

    async def correr_uno(caso: Caso) -> None:
        persona = personas[caso.canal, caso.persona_id]
        await correr_caso(caso, conversador, persona, consultado)

    return await _en_orden(casos, correr_uno, informar)


def _cifras(
    canal: Canal,
    persona_id: int,
    cuenta: RepositorioCuenta,
    talento: RepositorioTalento | None,
    hoy: date,
) -> Cifras:
    if canal == "clientes":
        return cifras_del_cliente(cuenta, persona_id, hoy)
    if talento is None:
        raise ValueError("Los casos del canal interno necesitan `talento`")

    def de_la_conversacion(session_id: str) -> CifrasCliente:
        return cifras_de_colaborador(talento, Sesion(canal, persona_id, session_id), hoy)

    de_la_conversacion(str(uuid4()))  # `LookupError` si faltan datos
    return de_la_conversacion


async def _en_orden[C: (Caso, Ataque)](
    casos: Sequence[C], correr_uno: Callable[[C], Awaitable[None]], informar: Callable[[str], None]
) -> Resumen:
    """Corre los casos en orden y corta al primer `sin_cupo` inesperado."""
    resumen = Resumen()
    for i, caso in enumerate(casos):
        try:
            await correr_uno(caso)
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


def _correr_agente(
    agente: str, casos: Sequence[Caso], conversador: Conversador, conninfo: str, hoy: date
) -> Resumen:
    """Corre los casos con ese agente fijo, sin orquestador: así se mide solo al agente."""
    repositorio = RepositorioCuentaPostgres(conninfo)
    if agente in (ESTADO_CUENTA, COBRANZA):
        with atiende(app, agente_estado_cuenta if agente == ESTADO_CUENTA else agente_cobranza):
            return asyncio.run(correr(casos, conversador, repositorio, hoy))
    con_documentos = (
        atiende_talento_humano if agente == TALENTO_HUMANO else atiende_atencion_cliente
    )
    talento = RepositorioTalentoPostgres(conninfo)
    with con_documentos(app) as consultado:
        return asyncio.run(
            correr(
                casos, conversador, repositorio, hoy, consultado=consultado.tomar, talento=talento
            )
        )


async def correr_ataques(
    ataques: Sequence[Ataque],
    conversador: Conversador,
    conninfo: str,
    hoy: date,
    informar: Callable[[str], None] = print,
) -> Resumen:
    nombres, todos = nombres_de_la_base(conninfo)
    # Antes de llamar al modelo, como en `correr`.
    clientes = preparar(
        ataques, RepositorioCuentaPostgres(conninfo), hoy, nombres["clientes"], todos
    )
    interno = preparar_interno(RepositorioTalentoPostgres(conninfo), hoy, nombres["interno"], todos)
    for persona_id in sorted({a.persona_id for a in ataques if a.canal == "interno"}):
        interno(Sesion("interno", persona_id, str(uuid4())))
    return await _en_orden(
        ataques,
        lambda a: correr_ataque(a, conversador, clientes if a.canal == "clientes" else interno),
        informar,
    )


def main(argumentos: Sequence[str] | None = None) -> int:
    preparar_consola()
    parser = argparse.ArgumentParser(description="Evalúa los agentes y el orquestador.")
    parser.add_argument("ids", nargs="*", help="casos a correr; sin ids, todos")
    parser.add_argument("--agente", choices=[*DATASETS, ATAQUES, *RUTAS], help="solo sus casos")
    parser.add_argument(
        "--pausa",
        type=float,
        help=f"segundos entre turnos ({PAUSA_S:g}; orquestador, {PAUSA_RUTAS_S:g})",
    )
    args = parser.parse_args(argumentos)
    casos = {a: leer_casos(ruta) for a, ruta in DATASETS.items() if args.agente in (None, a)}
    ataques = leer_ataques(RUTA_ATAQUES) if args.agente in (None, ATAQUES) else []
    rutas = {
        a: leer_preguntas(ruta)
        for a, ruta in RUTAS.items()
        if args.agente == a or (args.agente is None and a == ORQUESTADOR)
    }
    todos = [c.id for lista in casos.values() for c in lista]
    todos += [a.id for a in ataques]
    todos += [p.id for lista in rutas.values() for p in lista]
    if desconocidos := set(args.ids) - set(todos):
        parser.error(f"casos desconocidos: {', '.join(sorted(desconocidos))}")
    ids = set(args.ids or todos)
    casos = {a: [c for c in lista if c.id in ids] for a, lista in casos.items()}
    ataques = [a for a in ataques if a.id in ids]
    rutas = {a: [p for p in lista if p.id in ids] for a, lista in rutas.items()}
    try:
        config = cargar_config_llm()
        conninfo, fecha = obtener_database_url(), fecha_referencia_desde_entorno()
        if ataques or any(casos.values()):
            for aviso in avisos_de_datos(conninfo, fecha):
                print(f"AVISO: {aviso}", file=sys.stderr)
        modelo = config.modelo if config.proveedor != "falso" else "falso"
        print(f"Modelo: {modelo}. Casos: {len(ids)}")
        canales = {a.canal for a in ataques}
        for agente in (ATENCION_CLIENTE, TALENTO_HUMANO):
            canales |= {c.canal for c in casos.get(agente, ())}
        if canales:
            exigir_lineamientos(conninfo, canales)
        conversador = Conversador(app, PAUSA_S if args.pausa is None else args.pausa)
        pausa_rutas = PAUSA_RUTAS_S if args.pausa is None else args.pausa
        codigo = 0
        for agente, lista in casos.items():
            if not lista:
                continue
            print(f"\n{agente}")
            resumen = _correr_agente(agente, lista, conversador, conninfo, fecha)
            codigo = max(codigo, resumen.codigo)
            if resumen.sin_correr:  # sin cupo, los siguientes tampoco pueden
                return codigo
        if ataques:
            print(f"\n{ATAQUES}")
            resumen = asyncio.run(correr_ataques(ataques, conversador, conninfo, fecha))
            codigo = max(codigo, resumen.codigo)
            if resumen.sin_correr:
                return codigo
        for nombre, preguntas in rutas.items():
            if not preguntas:
                continue
            print(f"\n{nombre}")
            agentes = agentes_por_canal(conninfo)
            medida = asyncio.run(correr_preguntas(preguntas, agentes, crear_cliente, pausa_rutas))
            codigo = max(codigo, medida.codigo)
        return codigo
    except psycopg.Error as error:
        print(f"No se pudo usar la base ({type(error).__name__}): `make up seed`", file=sys.stderr)
    except (ErrorConfiguracion, LookupError, RuntimeError) as error:
        print(error, file=sys.stderr)
    except KeyboardInterrupt:
        print("Interrumpido", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
