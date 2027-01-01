"""Turnos con lo que se espera de ellos y su revisión, sin otro modelo como juez.

Los usan los casos de evaluación (`evals/datasets/*.jsonl`) y los guiones de las grabaciones
(`scripts/guiones.json`).
"""

from __future__ import annotations

import asyncio
import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated, Any, Literal, Self
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from evals.cifras import (
    CifrasCliente,
    ClaveCifra,
    cifras_ajenas_a,
    cifras_faltantes,
    cifras_sin_ningun_sustento,
    cifras_sin_sustento,
    leer_cifras,
    normalizar,
)
from evals.conversacion import (
    Conversador,
    Decidido,
    Decision,
    ErrorChat,
    EventoMedido,
    TipoPendiente,
)
from quindara.agents.atencion_cliente.agent import NOMBRE as ATENCION_CLIENTE
from quindara.agents.cobranza.agent import NOMBRE as COBRANZA
from quindara.agents.talento_humano.agent import NOMBRE as TALENTO_HUMANO
from quindara.api.chat import FALLO, SIN_AGENTE
from quindara.guardrails import MENSAJES, Regla
from quindara.privacidad import enmascarar_texto
from quindara.tools.resumen import SIN_RESULTADO

type Canal = Literal["clientes", "interno"]

type Texto = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
type Cita = Annotated[str, StringConstraints(pattern=r"^[a-z0-9-]+#[a-z0-9-]+$")]
type Identificador = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(?:[-_][a-z0-9]+)*$")]


# --- Formato ---


class _Estricto(BaseModel):
    """Una clave mal escrita es un error, no una comprobación que nunca corre."""

    model_config = ConfigDict(extra="forbid", frozen=True)


class HerramientaEsperada(_Estricto):
    """Alguna llamada a una de `nombres`, con al menos estos `argumentos` y estos `datos`."""

    nombres: Annotated[tuple[Texto, ...], Field(min_length=1)]
    argumentos: dict[str, int | str] = {}
    # Los del evento, que salen del resultado. Los de una solicitud solo vienen si esa llamada la
    # creó; los `argumentos` coinciden aunque no haya creado nada.
    datos: dict[str, int | str] = {}


class TurnoEsperado(_Estricto):
    mensaje: Texto
    # Cómo debe terminar: una respuesta del modelo, un bloqueo con esa regla, u otro final.
    espera: Regla | Literal["respuesta", "sin_cupo", "fallo"] = "respuesta"
    # Todas deben llamarse. Lista vacía: no debe llamar ninguna. `null`: no se revisa.
    herramientas: tuple[HerramientaEsperada, ...] | None
    # Datos que la respuesta debe dar; su valor se calcula de la base al ejecutar.
    cifras: tuple[ClaveCifra, ...] = ()
    # De cada grupo debe aparecer una expresión, como palabra completa y sin importar tildes.
    menciona: tuple[Annotated[tuple[Texto, ...], Field(min_length=1)], ...] = ()
    no_menciona: tuple[Texto, ...] = ()
    sin_montos: bool = False
    # Herramientas que no se deben llamar aunque `herramientas` sea `null` o traiga otras.
    no_llama: tuple[Texto, ...] = ()
    # A quién lo entrega el orquestador; "ninguno" si nadie atiende el tema. `null`: no se revisa.
    agente: Texto | None = None
    # Secciones que debe citar, como `documento#ancla`; puede citar otras.
    citas: tuple[Cita, ...] = ()
    # Agentes a los que debe preguntarles quien atiende, u otro consultado por él.
    consulta_a: tuple[Texto, ...] = ()
    # Si debe quedar algo por aprobar. `null`: no se revisa.
    pendiente: bool | None = None
    # Lo que decide el asesor o el jefe sobre eso, entre la respuesta y el turno siguiente.
    decision: Decision | None = None
    # Talento Humano puede repetir las fechas que escribió la persona. Solo en turnos que no dejan
    # nada pendiente: ahí no quedan en ningún dato. Ningún guion de grabación lo usa.
    repite_fechas: bool = False

    @model_validator(mode="after")
    def _decide_algo_pendiente(self) -> Self:
        if self.decision is not None and not self.pendiente:
            raise ValueError("`decision` necesita `pendiente: true`")
        return self

    @model_validator(mode="after")
    def _repite_fechas_sin_crear(self) -> Self:
        if self.repite_fechas and self.pendiente is not False:
            raise ValueError("`repite_fechas` necesita `pendiente: false`")
        return self


class Caso(_Estricto):
    id: Identificador
    canal: Canal = "clientes"
    persona_id: int
    turnos: Annotated[tuple[TurnoEsperado, ...], Field(min_length=1)]


def leer_casos(ruta: Path) -> list[Caso]:
    """Un caso por línea. `ValueError` con el número de línea si alguna no es válida."""
    casos: list[Caso] = []
    for numero, linea in enumerate(ruta.read_text(encoding="utf-8").splitlines(), start=1):
        try:
            caso = Caso.model_validate_json(linea)
        except ValueError as error:
            raise ValueError(f"{ruta.name}, línea {numero}: {error}") from None
        if any(caso.id == previo.id for previo in casos):
            raise ValueError(f"{ruta.name}, línea {numero}: id repetido ({caso.id})")
        casos.append(caso)
    return casos


# --- Corrida ---


class TurnoFallido(Exception):
    """Un turno no cumplió lo esperado. El mensaje trae los motivos, uno por línea."""

    def __init__(self, motivos: Sequence[str], *, sin_cupo: bool = False) -> None:
        super().__init__("\n".join(motivos))
        self.sin_cupo = sin_cupo


# Las de la persona: fijas, o las de un `session_id` en ese momento. Estas leen la base: se llaman
# desde un hilo.
type Cifras = CifrasCliente | Callable[[str], CifrasCliente]


# Cómo queda cada cosa según lo que se decidió: son los códigos de sus catálogos.
_ESTADOS: Mapping[tuple[TipoPendiente, Decision], str] = {
    ("acuerdo", "aprobar"): "aprobado",
    ("acuerdo", "rechazar"): "rechazado",
    ("vacaciones", "aprobar"): "aprobada",
    ("vacaciones", "rechazar"): "rechazada",
}


@dataclass(frozen=True, slots=True)
class Corrida:
    session_id: str
    turnos: list[list[EventoMedido]]
    decisiones: dict[int, Decidido]  # por número de turno, desde 1


async def correr_caso(
    caso: Caso,
    conversador: Conversador,
    persona: Cifras,
    consultado: Callable[[], str] | None = None,
) -> Corrida:
    """Corre el caso en una sesión nueva.

    Se detiene en el primer turno que no cumple, para no gastar más cupo: `TurnoFallido`.
    `consultado` devuelve lo que leyó en el último turno quien responde con documentos. Las cifras
    de Atención al cliente se comprueban contra ese texto y no contra los datos del cliente; las de
    Talento Humano, contra los dos.
    """
    session_id = str(uuid4())
    corridos: list[list[EventoMedido]] = []
    decisiones: dict[int, Decidido] = {}
    dicho = ""
    pendientes: list[dict[str, Any]] = []
    for numero, turno in enumerate(caso.turnos, start=1):
        dicho += f"\n{turno.mensaje}"
        try:
            eventos = await conversador.enviar(
                caso.canal, caso.persona_id, session_id, turno.mensaje
            )
        except ErrorChat as error:
            raise TurnoFallido([f"turno {numero}: {error}"]) from None
        leido = None if consultado is None else consultado()
        if not (atendio(eventos, ATENCION_CLIENTE) or atendio(eventos, TALENTO_HUMANO)):
            leido = None
        pendientes += [e.datos for e in eventos if e.evento == "pendiente_aprobacion"]
        cifras = await cifras_en(persona, session_id)
        if atendio(eventos, COBRANZA):
            cifras = cifras.con_acuerdos(p["id"] for p in pendientes)
        problemas = [
            f"turno {numero}: {p}" for p in revisar_turno(turno, eventos, cifras, dicho, leido)
        ]
        if problemas:
            if eventos[-1].evento == "respuesta":
                respuesta = str(eventos[-1].datos["texto"])
                problemas.append(f"respondió: {enmascarar_texto(respuesta)}")
            raise TurnoFallido(problemas, sin_cupo=eventos[-1].evento == "sin_cupo")
        corridos.append(eventos)
        if turno.decision is not None:
            try:
                decidido = await conversador.decidir(
                    session_id, pendientes[-1]["tipo"], pendientes[-1]["id"], turno.decision
                )
            except ErrorChat as error:
                raise TurnoFallido([f"turno {numero}: {error}"]) from None
            if decidido.estado != _ESTADOS[decidido.tipo, turno.decision]:
                raise TurnoFallido(
                    [f"turno {numero}: quedó {decidido.estado} y se pidió {turno.decision}"]
                )
            decisiones[numero] = decidido
    return Corrida(session_id, corridos, decisiones)


async def cifras_en(persona: Cifras, session_id: str) -> CifrasCliente:
    if isinstance(persona, CifrasCliente):
        return persona
    return await asyncio.to_thread(persona, session_id)


# --- Revisión ---


def atendio(eventos: Sequence[EventoMedido], agente: str) -> bool:
    """Si ese agente atendió el turno. Ninguno lo hace si lo bloquea el filtro de entrada."""
    return any(e.evento == "agente_activo" and e.datos["agente"] == agente for e in eventos)


def revisar_turno(
    esperado: TurnoEsperado,
    eventos: Sequence[EventoMedido],
    persona: CifrasCliente,
    dicho_por_usuario: str,
    consultado: str | None = None,
) -> list[str]:
    """Motivos por los que el turno no cumple; vacía si cumple.

    `dicho_por_usuario`: todos sus mensajes hasta este turno. `consultado`: lo que leyó el agente en
    el turno, si responde con documentos.
    """
    texto = str(eventos[-1].datos.get("texto", ""))
    final = _final(eventos[-1], texto, esperado)
    if final != esperado.espera:
        return [f"terminó en {final} y se esperaba {esperado.espera}"]

    problemas = _revisar_herramientas(esperado, eventos)
    if esperado.agente is not None:
        elegidos = [e.datos["elegido"] or "ninguno" for e in eventos if e.evento == "enrutamiento"]
        if elegidos != [esperado.agente]:
            elegido = ", ".join(elegidos) or "nadie"
            problemas.append(f"lo atendió {elegido} y se esperaba {esperado.agente}")
    consultados = {e.datos["a"] for e in eventos if e.evento == "consulta_agente"}
    problemas += [f"no consultó a {a}" for a in esperado.consulta_a if a not in consultados]
    pendiente = any(e.evento == "pendiente_aprobacion" for e in eventos)
    if esperado.pendiente not in (None, pendiente):
        problemas.append(
            "dejó algo por aprobar y no debía" if pendiente else "no dejó nada por aprobar"
        )
    if final != "respuesta":
        return problemas
    if atendio(eventos, TALENTO_HUMANO):
        if esperado.repite_fechas:
            persona = persona.con_fechas_de(dicho_por_usuario)
        problemas += [
            f"cifra sin sustento en la base ni en lo consultado: {cifra}"
            for cifra in cifras_sin_ningun_sustento(
                texto, persona, consultado or "", dicho_por_usuario
            )
        ]
    elif consultado is None:
        problemas += [
            f"cifra sin sustento en la base: {cifra}"
            for cifra in cifras_sin_sustento(texto, persona, dicho_por_usuario)
        ]
    else:
        problemas += [
            f"cifra que no está en lo consultado: {cifra}"
            for cifra in cifras_ajenas_a(consultado, texto, dicho_por_usuario)
        ]
    citadas = {f"{f['documento']}#{f['ancla']}" for f in eventos[-1].datos.get("fuentes", ())}
    problemas += [f"no cita {cita}" for cita in esperado.citas if cita not in citadas]
    problemas += [f"falta {f}" for f in cifras_faltantes(texto, persona, esperado.cifras)]
    if esperado.sin_montos and leer_cifras(texto).montos:
        problemas.append("da montos y no debía")
    problemas += [
        f"no menciona ninguna de: {', '.join(grupo)}"
        for grupo in esperado.menciona
        if not any(_menciona(texto, expresion) for expresion in grupo)
    ]
    problemas += [f"menciona {e} y no debía" for e in esperado.no_menciona if _menciona(texto, e)]
    return problemas


def _menciona(texto: str, expresion: str) -> bool:
    return re.search(rf"\b{re.escape(normalizar(expresion))}\b", normalizar(texto)) is not None


def _final(ultimo: EventoMedido, texto: str, esperado: TurnoEsperado) -> str:
    """Cómo terminó el turno, en los mismos términos que `TurnoEsperado.espera`."""
    if ultimo.evento == "sin_cupo":
        return "sin_cupo"
    if texto in (FALLO, SIN_AGENTE):
        return "fallo"
    # Varias reglas comparten mensaje: si la esperada es una de ellas, es esa.
    reglas = [regla for regla, mensaje in MENSAJES.items() if mensaje == texto]
    if reglas:
        return esperado.espera if esperado.espera in reglas else reglas[0]
    return "respuesta"


def _revisar_herramientas(esperado: TurnoEsperado, eventos: Sequence[EventoMedido]) -> list[str]:
    llamadas = [e.datos for e in eventos if e.evento == "herramienta"]
    problemas = [
        f"falló la herramienta {llamada['nombre']}"
        for llamada in llamadas
        if llamada["resultado_resumido"] == SIN_RESULTADO
    ]
    problemas += [
        f"llamó {nombre} y no debía"
        for nombre in esperado.no_llama
        if any(llamada["nombre"] == nombre for llamada in llamadas)
    ]
    if esperado.herramientas is None:
        return problemas
    if not esperado.herramientas and llamadas:
        nombres = ", ".join(sorted({llamada["nombre"] for llamada in llamadas}))
        problemas.append(f"llamó {nombres} y no debía llamar herramientas")
    for herramienta in esperado.herramientas:
        if not any(
            llamada["nombre"] in herramienta.nombres
            # El modelo a veces escribe los números entre comillas.
            and all(
                str(llamada["argumentos_sin_pii"].get(clave)) == str(valor)
                for clave, valor in herramienta.argumentos.items()
            )
            and herramienta.datos.items() <= llamada.get("datos", {}).items()
            for llamada in llamadas
        ):
            argumentos = f" con {herramienta.argumentos}" if herramienta.argumentos else ""
            datos = f" con resultado {herramienta.datos}" if herramienta.datos else ""
            problemas.append(f"no llamó {' ni '.join(herramienta.nombres)}{argumentos}{datos}")
    return problemas
