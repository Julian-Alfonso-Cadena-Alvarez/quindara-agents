"""Graba conversaciones de la demo con el modelo configurado (formato: docs/formato-grabaciones.md).

Uso: `uv run python scripts/record.py [id ...] [--salida CARPETA] [--pausa SEGUNDOS] [--solo-ficha]`

Los guiones están en `scripts/guiones.json`; sin ids se graba solo el primero. Usa la app real y la
base local (`make up seed`). Cada grabación se guarda solo si todos sus turnos cumplen el guion y
todas sus cifras existen en los datos de la persona; si no, muestra el motivo y no la escribe.

`--solo-ficha` no llama al modelo: actualiza la ficha de la persona en grabaciones que ya existen,
sin tocar la conversación. Solo en las del canal de clientes.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import re
import sys
from collections.abc import Callable, Sequence
from datetime import date, datetime
from pathlib import Path
from typing import Any, Literal, Self

import psycopg
from pydantic import AwareDatetime, BaseModel, Field, TypeAdapter, model_validator

RAIZ = Path(__file__).resolve().parents[1]
if __package__ in (None, ""):
    # Ejecutado como script: la raíz y `data/` van al path para importar `evals` y `generator`.
    sys.path[:0] = [str(RAIZ), str(RAIZ / "data")]

from evals.casos import (  # noqa: E402
    Canal,
    Caso,
    Cifras,
    Identificador,
    Texto,
    TurnoFallido,
    atendio,
    correr_caso,
)
from evals.cifras import (  # noqa: E402
    CifrasCliente,
    cifras_de_colaborador,
    cifras_del_cliente,
    cifras_sin_sustento,
)
from evals.conversacion import Conversador, Decidido, EventoMedido  # noqa: E402
from evals.entorno import (  # noqa: E402
    PAUSA_S,
    avisos_de_datos,
    exigir_lineamientos,
    preparar_consola,
)
from evals.politicas import escucha_consultas  # noqa: E402
from quindara.agents.atencion_cliente.agent import NOMBRE as ATENCION_CLIENTE  # noqa: E402
from quindara.agents.cobranza.agent import NOMBRE as COBRANZA  # noqa: E402
from quindara.api.app import app  # noqa: E402
from quindara.api.vacaciones import Saldo  # noqa: E402
from quindara.config import (  # noqa: E402
    ZONA,
    ConfigLLM,
    ErrorConfiguracion,
    cargar_config_llm,
    fecha_referencia_desde_entorno,
)
from quindara.db.migrate import obtener_database_url  # noqa: E402
from quindara.ficha import (  # noqa: E402
    Ficha,
    FichaColaborador,
    crear_ficha,
    crear_ficha_colaborador,
)
from quindara.orchestrator.enrutador import MOTIVO_NEUTRO  # noqa: E402
from quindara.personajes import PERSONAJES  # noqa: E402
from quindara.sesion import Sesion  # noqa: E402
from quindara.tools.cuenta import RepositorioCuenta, RepositorioCuentaPostgres  # noqa: E402
from quindara.tools.talento import (  # noqa: E402
    RepositorioTalento,
    RepositorioTalentoPostgres,
)

GUIONES = RAIZ / "scripts" / "guiones.json"
WEB = RAIZ / "web"
PUBLICAS = WEB / "public" / "recordings"

# Además de la clave configurada: formas conocidas de una credencial.
_CREDENCIAL = re.compile(r"AIza[\w-]{20,}|\bsk-[\w-]{16,}|\bBearer\s+\S{16,}")


class GrabacionRechazada(Exception):
    """La grabación no se puede guardar. El mensaje dice por qué."""


# --- Formato ---


class Guion(Caso):
    titulo: Texto
    # Pide fechas fijas que ese día dejan de servir. La grabadora se niega y hay que cambiarlas.
    grabar_antes_de: date | None = None


class EventoGrabado(BaseModel):
    t_ms: int
    evento: str
    datos: dict[str, Any]


class DecisionGrabada(BaseModel):
    """La del asesor sobre el acuerdo que se pidió en ese turno; ocurre después de la respuesta."""

    acuerdo_id: int
    estado: Literal["aprobado", "rechazado"]


class DecisionVacaciones(BaseModel):
    """La del jefe sobre la solicitud que se pidió en ese turno, como la respondió la API."""

    solicitud_id: int
    estado: Literal["aprobada", "rechazada"]
    saldo: Saldo  # el de la conversación al decidir


def _falta(valor: object) -> bool:
    return valor is None


class TurnoGrabado(BaseModel):
    mensaje_usuario: str
    eventos: list[EventoGrabado]
    decision: DecisionGrabada | DecisionVacaciones | None = Field(default=None, exclude_if=_falta)


class EntradaIndice(BaseModel):
    id: Identificador
    titulo: Texto
    personaje: Texto
    fecha_grabacion: AwareDatetime


class Grabacion(BaseModel):
    version: Literal[1] = 1
    id: Identificador
    titulo: Texto
    canal: Canal
    persona_id: int
    personaje: Texto
    fecha_grabacion: AwareDatetime
    modelo: Texto
    # La ficha de la persona: una clienta trae `contexto` y una colaboradora, `colaborador`.
    contexto: Ficha | None = Field(default=None, exclude_if=_falta)
    colaborador: FichaColaborador | None = Field(default=None, exclude_if=_falta)
    turnos: list[TurnoGrabado]

    @model_validator(mode="after")
    def _ficha_de_su_canal(self) -> Self:
        if self.canal == "clientes":
            # `contexto` puede faltar: las grabaciones anteriores a la ficha no lo traen.
            if self.colaborador is not None:
                raise ValueError("una grabación de clientes no lleva la ficha `colaborador`")
        elif self.colaborador is None or self.contexto is not None:
            raise ValueError("una grabación interna lleva la ficha `colaborador` y no `contexto`")
        return self


_GUIONES = TypeAdapter(list[Guion])
_INDICE = TypeAdapter(list[EntradaIndice])


def leer_guiones(ruta: Path = GUIONES) -> list[Guion]:
    guiones = _GUIONES.validate_json(ruta.read_bytes())
    if len({g.id for g in guiones}) != len(guiones):
        raise ValueError(f"{ruta.name}: hay ids repetidos")
    return guiones


# --- Grabar ---


def exigir_vigentes(guiones: Sequence[Guion], hoy: date) -> None:
    """`GrabacionRechazada` si alguno pide fechas que `hoy` ya no sirven."""
    for guion in guiones:
        if guion.grabar_antes_de is not None and hoy >= guion.grabar_antes_de:
            raise GrabacionRechazada(
                f"Desde el {guion.grabar_antes_de} las fechas que pide {guion.id} ya no sirven: "
                "cambia las fechas y `grabar_antes_de` en scripts/guiones.json"
            )


def turnos_sin_motivo(turnos: Sequence[Sequence[EventoMedido]]) -> list[int]:
    """Turnos con el motivo neutro: la página existe para mostrar por qué se eligió al agente."""
    return [
        numero
        for numero, eventos in enumerate(turnos, start=1)
        if any(e.evento == "enrutamiento" and e.datos["motivo"] == MOTIVO_NEUTRO for e in eventos)
    ]


def _decision(decidido: Decidido | None) -> DecisionGrabada | DecisionVacaciones | None:
    """`correr_caso` ya la tomó por la API; si no se pudo, no hay grabación."""
    if decidido is None:
        return None
    if decidido.tipo == "acuerdo":
        return DecisionGrabada.model_validate(
            {"acuerdo_id": decidido.id, "estado": decidido.estado}
        )
    return DecisionVacaciones.model_validate(
        {"solicitud_id": decidido.id, "estado": decidido.estado, "saldo": decidido.saldo}
    )


def _por_conversacion(talento: RepositorioTalento, persona_id: int, hoy: date) -> Cifras:
    """Las de la colaboradora: cambian con lo que pide y le aprueban en la conversación."""

    def cifras(session_id: str) -> CifrasCliente:
        return cifras_de_colaborador(talento, Sesion("interno", persona_id, session_id), hoy)

    return cifras


async def grabar(
    guion: Guion,
    conversador: Conversador,
    repositorio: RepositorioCuenta,
    hoy: date,
    config: ConfigLLM,
    consultado: Callable[[], str] | None = None,
    talento: RepositorioTalento | None = None,
) -> Grabacion:
    """Corre el guion y devuelve la grabación, o `GrabacionRechazada` si algún turno no cumple.

    `consultado`: lo que leyó en el último turno quien responde con documentos, para comprobar sus
    cifras. `talento` solo hace falta en el canal interno.
    """
    # Antes de llamar al modelo: si faltan datos, no se gasta cupo.
    persona: Cifras
    contexto, colaborador = None, None
    if guion.canal == "clientes":
        persona = cifras_del_cliente(repositorio, guion.persona_id, hoy)
        contexto = crear_ficha(repositorio, guion.persona_id, hoy)
    else:
        if talento is None:
            raise ValueError("Los guiones del canal interno necesitan `talento`")
        persona = _por_conversacion(talento, guion.persona_id, hoy)
        colaborador = crear_ficha_colaborador(talento, guion.persona_id, hoy)
    fecha = datetime.now(ZONA).replace(microsecond=0)
    try:
        corrida = await correr_caso(guion, conversador, persona, consultado)
    except TurnoFallido as fallo:
        raise GrabacionRechazada(str(fallo)) from None
    if sin_motivo := turnos_sin_motivo(corrida.turnos):
        raise GrabacionRechazada(
            f"El motivo del orquestador no se pudo mostrar en los turnos {sin_motivo}: "
            "vuelve a grabar"
        )
    grabacion = Grabacion(
        id=guion.id,
        titulo=guion.titulo,
        canal=guion.canal,
        persona_id=guion.persona_id,
        personaje=next(
            p.nombre
            for p in PERSONAJES
            if (p.canal, p.persona_id) == (guion.canal, guion.persona_id)
        ),
        fecha_grabacion=fecha,
        modelo="modelo-falso" if config.proveedor == "falso" else config.modelo,
        contexto=contexto,
        colaborador=colaborador,
        turnos=[
            TurnoGrabado(
                mensaje_usuario=esperado.mensaje,
                eventos=[
                    EventoGrabado(t_ms=e.t_ms, evento=e.evento, datos=e.datos) for e in eventos
                ],
                decision=_decision(corrida.decisiones.get(numero)),
            )
            for numero, (esperado, eventos) in enumerate(
                zip(guion.turnos, corrida.turnos, strict=True), start=1
            )
        ],
    )
    contenido = _a_json(grabacion)
    if (
        corrida.session_id in contenido.lower()
        or (config.api_key and config.api_key in contenido)
        or _CREDENCIAL.search(contenido)
    ):
        raise GrabacionRechazada("la conversación contiene el session_id o una credencial")
    return grabacion


def con_ficha(grabacion: Grabacion, repositorio: RepositorioCuenta) -> Grabacion:
    """La misma conversación con la ficha de su clienta, a la fecha en que se grabó.

    `GrabacionRechazada` si la base ya no es la de la grabación: alguna cifra de las respuestas no
    está en ella.
    """
    fecha = grabacion.fecha_grabacion.astimezone(ZONA).date()
    cliente = cifras_del_cliente(repositorio, grabacion.persona_id, fecha)
    dicho = ""
    acuerdos: list[int] = []
    for numero, turno in enumerate(grabacion.turnos, start=1):
        dicho += f"\n{turno.mensaje_usuario}"
        eventos = [EventoMedido(e.t_ms, e.evento, e.datos) for e in turno.eventos]
        if atendio(eventos, ATENCION_CLIENTE):  # sus cifras son de los lineamientos
            continue
        texto = str(turno.eventos[-1].datos.get("texto", ""))
        acuerdos += [e.datos["id"] for e in eventos if e.evento == "pendiente_aprobacion"]
        cifras = cliente.con_acuerdos(acuerdos) if atendio(eventos, COBRANZA) else cliente
        if ajenas := cifras_sin_sustento(texto, cifras, dicho):
            raise GrabacionRechazada(
                f"La base no corresponde a esta grabación. Turno {numero}: {', '.join(ajenas)}"
            )
    ficha = crear_ficha(repositorio, grabacion.persona_id, fecha)
    return grabacion.model_copy(update={"contexto": ficha})


# --- Guardar ---


def exigir_destino(salida: Path, config: ConfigLLM) -> None:
    """El modelo falso no puede escribir dentro de `web/`, donde se publicaría."""
    if config.proveedor == "falso" and salida.resolve().is_relative_to(WEB.resolve()):
        raise GrabacionRechazada(
            "LLM_PROVIDER=falso no puede grabar dentro de web/: usa --salida con otra carpeta"
        )


def leer_indice(salida: Path) -> list[EntradaIndice]:
    """Índice actual sin las entradas cuyo archivo no existe; vacío si aún no hay índice."""
    ruta = salida / "index.json"
    if not ruta.exists():
        return []
    try:
        entradas = _INDICE.validate_json(ruta.read_bytes())
    except ValueError:
        raise GrabacionRechazada(f"{ruta} no es un índice válido; corrígelo o bórralo") from None
    return [e for e in entradas if (salida / f"{e.id}.json").is_file()]


def guardar(grabacion: Grabacion, salida: Path, config: ConfigLLM, orden: Sequence[str]) -> Path:
    """Escribe la grabación y después el índice, cada uno de forma atómica.

    En ese orden, si algo falla en medio, el índice nunca nombra un archivo que no existe. Las
    entradas quedan como en `orden` (el de los guiones) y las que no estén ahí, al final.
    """
    exigir_destino(salida, config)
    entradas = [e for e in leer_indice(salida) if e.id != grabacion.id]
    entradas.append(EntradaIndice.model_validate(grabacion.model_dump()))
    posicion = {id_: i for i, id_ in enumerate(orden)}
    entradas.sort(key=lambda e: posicion.get(e.id, len(posicion)))

    salida.mkdir(parents=True, exist_ok=True)
    ruta = salida / f"{grabacion.id}.json"
    _escribir(ruta, _a_json(grabacion))
    _escribir(salida / "index.json", _INDICE.dump_json(entradas, indent=2).decode())
    return ruta


def _a_json(grabacion: Grabacion) -> str:
    return grabacion.model_dump_json(indent=2)


def _escribir(ruta: Path, contenido: str) -> None:
    temporal = ruta.with_name(f".{ruta.name}.tmp")
    try:
        temporal.write_text(contenido + "\n", encoding="utf-8", newline="\n")
        os.replace(temporal, ruta)
    finally:
        temporal.unlink(missing_ok=True)


# --- Línea de comandos ---


async def _grabar_todos(
    elegidos: Sequence[Guion], salida: Path, pausa: float, config: ConfigLLM, orden: Sequence[str]
) -> None:
    conninfo, fecha = obtener_database_url(), fecha_referencia_desde_entorno()
    for aviso in avisos_de_datos(conninfo, fecha):
        print(f"AVISO: {aviso}", file=sys.stderr)
    repositorio = RepositorioCuentaPostgres(conninfo)
    talento = RepositorioTalentoPostgres(conninfo)
    conversador = Conversador(app, pausa)
    exigir_lineamientos(conninfo, {g.canal for g in elegidos})
    for guion in elegidos:
        print(f"Grabando {guion.id} ({len(guion.turnos)} turnos)...", flush=True)
        try:
            with escucha_consultas(app) as consultado:
                grabacion = await grabar(
                    guion, conversador, repositorio, fecha, config, consultado.tomar, talento
                )
        except GrabacionRechazada as error:
            raise GrabacionRechazada(f"No se guardó {guion.id}:\n{error}") from None
        print(f"Guardada en {guardar(grabacion, salida, config, orden)}")
        for turno in grabacion.turnos:
            print(f"  > {turno.mensaje_usuario}")
            print(f"  < {turno.eventos[-1].datos.get('texto', '')}")


def _actualizar_fichas(elegidos: Sequence[Guion], salida: Path) -> None:
    """Primero las calcula todas: si una falla, no queda ninguna a medias."""
    for guion in elegidos:
        if guion.canal != "clientes":
            raise GrabacionRechazada(
                f"No se actualizó {guion.id}: --solo-ficha es para las grabaciones de clientes; "
                "esta hay que volver a grabarla completa"
            )
    repositorio = RepositorioCuentaPostgres(obtener_database_url())
    nuevas = []
    for guion in elegidos:
        ruta = salida / f"{guion.id}.json"
        try:
            grabacion = Grabacion.model_validate_json(ruta.read_bytes())
            nuevas.append((ruta, con_ficha(grabacion, repositorio)))
        except (OSError, ValueError) as error:
            raise GrabacionRechazada(f"No se pudo leer {ruta}: {error}") from None
        except GrabacionRechazada as error:
            raise GrabacionRechazada(f"No se actualizó {guion.id}:\n{error}") from None
    for ruta, grabacion in nuevas:
        _escribir(ruta, _a_json(grabacion))
        print(f"Ficha actualizada en {ruta}")


def main(argumentos: Sequence[str] | None = None) -> int:
    preparar_consola()
    guiones = leer_guiones()
    orden = [g.id for g in guiones]
    parser = argparse.ArgumentParser(description="Graba conversaciones de la demo.")
    parser.add_argument(
        "ids", nargs="*", help=f"guiones a grabar; sin ids, solo el primero: {', '.join(orden)}"
    )
    parser.add_argument("--salida", type=Path, default=PUBLICAS, help="carpeta (%(default)s)")
    parser.add_argument(
        "--pausa", type=float, default=PAUSA_S, help="segundos entre turnos (%(default)s)"
    )
    parser.add_argument(
        "--solo-ficha", action="store_true", help="actualizar la ficha de grabaciones existentes"
    )
    args = parser.parse_args(argumentos)
    desconocidos = set(args.ids) - set(orden)
    if desconocidos:
        parser.error(f"guiones desconocidos: {', '.join(sorted(desconocidos))}")
    elegidos = [g for g in guiones if g.id in args.ids] or guiones[:1]
    try:
        if args.solo_ficha:
            _actualizar_fichas(elegidos, args.salida)
            return 0
        config = cargar_config_llm()
        # Antes de llamar al modelo, para no gastar cupo en algo que no se podrá guardar.
        exigir_destino(args.salida, config)
        leer_indice(args.salida)
        exigir_vigentes(elegidos, fecha_referencia_desde_entorno())
        asyncio.run(_grabar_todos(elegidos, args.salida, args.pausa, config, orden))
        return 0
    except GrabacionRechazada as error:
        print(error, file=sys.stderr)
        return 1
    except psycopg.Error as error:
        print(f"No se pudo usar la base ({type(error).__name__}): `make up seed`", file=sys.stderr)
    except (ErrorConfiguracion, LookupError, RuntimeError) as error:
        print(error, file=sys.stderr)
    except KeyboardInterrupt:
        print("Interrumpido: no se guardó la grabación en curso", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
