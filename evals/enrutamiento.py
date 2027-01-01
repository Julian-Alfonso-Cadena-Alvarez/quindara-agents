"""Mide al orquestador: a qué agente manda cada pregunta de `evals/datasets/routing.jsonl`.

Lo llama directamente, sin correr el agente elegido, para gastar una sola llamada por pregunta. La
corrida aprueba con `META` de acierto, no con todas las preguntas bien.
"""

from __future__ import annotations

import asyncio
from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from statistics import median
from time import perf_counter
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, TypeAdapter

from evals.casos import Canal, Identificador, Texto
from quindara.agents.comun import AgenteChat
from quindara.api.agentes import (
    agente_atencion_cliente,
    agente_cobranza,
    agente_estado_cuenta,
    agente_talento_humano,
    agentes_del_canal,
)
from quindara.api.chat import es_falta_de_cupo
from quindara.api.sesion import SesionAbierta
from quindara.llm import ClienteChat
from quindara.orchestrator.enrutador import NINGUNO, elegir
from quindara.sesion import Sesion, Turno
from quindara.tools.cobranza import RepositorioCobranzaPostgres
from quindara.tools.cuenta import RepositorioCuentaPostgres

META = 0.95
ERROR = "error"  # el orquestador no dio una decisión válida


class Pregunta(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    id: Identificador
    canal: Canal = "clientes"
    mensaje: Texto
    esperado: str | None  # código del agente; `null`: ninguno
    previos: tuple[Turno, ...] = ()
    mezclada: bool = False  # pide dos temas; `esperado` es el principal


@dataclass
class ResumenRutas:
    total: int
    matriz: Counter[tuple[str, str]] = field(default_factory=Counter)  # (esperado, elegido)
    tiempos_ms: list[float] = field(default_factory=list)
    sin_correr: list[str] = field(default_factory=list)  # por falta de cupo

    @property
    def aciertos(self) -> int:
        return sum(n for (esperado, elegido), n in self.matriz.items() if esperado == elegido)

    @property
    def codigo(self) -> int:
        return 2 if self.sin_correr else 0 if self.aciertos >= META * self.total else 1


def leer_preguntas(ruta: Path) -> list[Pregunta]:
    lineas = ruta.read_text(encoding="utf-8").splitlines()
    preguntas = TypeAdapter(list[Pregunta]).validate_json(f"[{','.join(lineas)}]")
    if len({p.id for p in preguntas}) != len(preguntas):
        raise ValueError(f"{ruta.name}: hay ids repetidos")
    return preguntas


def agentes_por_canal(conninfo: str) -> dict[Canal, tuple[AgenteChat, ...]]:
    """Los del registro. No consultan la base: aquí solo se usan su nombre y su descripción."""
    cuenta = RepositorioCuentaPostgres(conninfo)

    def agentes(canal: Canal) -> tuple[AgenteChat, ...]:
        return agentes_del_canal(
            SesionAbierta(Sesion(canal, 1, str(uuid4())), ()),
            agente_estado_cuenta(cuenta),
            agente_atencion_cliente(conninfo),
            agente_cobranza(cuenta, RepositorioCobranzaPostgres(conninfo)),
            agente_talento_humano(conninfo),
            "local",
        )

    return {"clientes": agentes("clientes"), "interno": agentes("interno")}


async def correr_preguntas(
    preguntas: Sequence[Pregunta],
    agentes: Mapping[Canal, Sequence[AgenteChat]],
    fabrica: Callable[[], ClienteChat],
    pausa_s: float = 0,
    informar: Callable[[str], None] = print,
) -> ResumenRutas:
    """Corre las preguntas en orden y corta si el proveedor no da cupo."""
    resumen = ResumenRutas(len(preguntas))
    for i, pregunta in enumerate(preguntas):
        if i:
            await asyncio.sleep(pausa_s)
        esperado = pregunta.esperado or NINGUNO
        cliente = fabrica()  # uno por pregunta, como en `/chat`: el tiempo incluye la conexión
        inicio = perf_counter()
        try:
            decision = await elegir(
                cliente, agentes[pregunta.canal], pregunta.mensaje, pregunta.previos
            )
        except Exception as error:
            if es_falta_de_cupo(error):
                resumen.sin_correr = [p.id for p in preguntas[i:]]
                informar(f"SIN CUPO  {pregunta.id}: se corta la corrida")
                break
            elegido, motivo = ERROR, type(error).__name__
        else:
            resumen.tiempos_ms.append((perf_counter() - inicio) * 1000)
            elegido = decision.elegido.nombre if decision.elegido else NINGUNO
            motivo = decision.motivo
        finally:
            await cliente.close()
        resumen.matriz[esperado, elegido] += 1
        estado = "BIEN " if elegido == esperado else "FALLA"
        informar(f"{estado}     {pregunta.id}: {elegido}. {motivo}")
        if elegido != esperado:
            informar(f"          esperado: {esperado}; mensaje: {pregunta.mensaje}")
    canales = {p.canal for p in preguntas}
    nombres = [a.nombre for canal in agentes if canal in canales for a in agentes[canal]]
    _informar_totales(resumen, [*nombres, NINGUNO], informar)
    return resumen


def _informar_totales(
    resumen: ResumenRutas, opciones: Sequence[str], informar: Callable[[str], None]
) -> None:
    corridas = resumen.matriz.total()
    columnas = [*opciones, ERROR]
    informar("\nEsperado (filas) y elegido (columnas):")
    informar(" " * 18 + "".join(f"{c:>18}" for c in columnas))
    for fila in opciones:
        informar(f"{fila:<18}" + "".join(f"{resumen.matriz[fila, c]:>18}" for c in columnas))
    if corridas:
        informar(
            f"\n{resumen.aciertos} de {corridas} bien ({resumen.aciertos / corridas:.1%}); "
            f"meta {META:.0%}. Sin correr: {len(resumen.sin_correr)}"
        )
    if resumen.tiempos_ms:
        informar(
            f"Tiempo del orquestador: mediana {median(resumen.tiempos_ms):.0f} ms, "
            f"peor caso {max(resumen.tiempos_ms):.0f} ms"
        )
