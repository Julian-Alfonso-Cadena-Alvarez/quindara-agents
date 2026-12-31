"""Cobranza: política, herramientas y `/chat`, con modelo falso y sin base."""

from __future__ import annotations

import asyncio
import json
import re
from collections.abc import Callable, Iterator
from dataclasses import replace
from datetime import date
from decimal import Decimal
from typing import Any
from uuid import uuid4

import pytest
from agent_framework import FunctionInvocationContext
from fastapi.testclient import TestClient

from generator.personajes import DIAS_MORA_MAXIMO_ACUERDO
from quindara.agents.cobranza.agent import PROMPT
from quindara.agents.cobranza.politica import (
    CUOTAS_MAXIMO,
    CUOTAS_MINIMO,
    DIAS_MORA_MAXIMO,
    EXPLICACION,
    impedimento,
    valor_cuota,
)
from quindara.agents.cobranza.tools import crear_herramientas
from quindara.agents.estado_cuenta.calculos import formato_pesos, situacion
from quindara.api.agentes import agente_cobranza, agente_estado_cuenta, agente_fijo
from quindara.api.app import app
from quindara.guardrails import revisar_salida
from quindara.interagent import ConsultasDelTurno, herramientas_de_consulta
from quindara.llm import LlamadaHerramienta, ModeloFalso
from quindara.rag.documentos import DIRECTORIO_DOCUMENTOS, leer_carpeta
from quindara.sesion import Sesion, SesionRechazada, kwargs_de_sesion
from quindara.tools.cuenta import RepositorioCuenta
from tests.unit.conftest import CobranzaFalsa
from tests.unit.test_chat import cuerpo, leer_sse

HOY = date(2026, 12, 21)
AL_DIA, MORA_45, MORA_120 = 1, 2, 3  # clientes
CREDITO_45, CREDITO_120 = 3, 4


# --- Política ---


def test_los_topes_son_los_del_documento() -> None:
    secciones = {
        s.ancla: s.texto
        for s in leer_carpeta(DIRECTORIO_DOCUMENTOS / "clientes")
        if s.documento == "mora-y-acuerdos"
    }
    quien = secciones["quien-puede-pedir-un-acuerdo-de-pago"]
    assert f"de 1 a {DIAS_MORA_MAXIMO} días de mora" in quien
    assert "no tienen otro acuerdo pendiente de aprobación ni uno aprobado" in quien
    assert f"Con más de {DIAS_MORA_MAXIMO} días" in secciones["mas-de-90-dias-de-mora"]
    condiciones = secciones["condiciones-del-acuerdo"]
    assert f"{CUOTAS_MINIMO} a {CUOTAS_MAXIMO} cuotas mensuales iguales" in condiciones
    assert DIAS_MORA_MAXIMO_ACUERDO == DIAS_MORA_MAXIMO


@pytest.mark.parametrize(
    ("dias", "acuerdos", "esperado"),
    [
        (0, [], "sin_mora"),
        (1, [], None),
        (45, ["rechazado"], None),
        (90, [], None),
        (90, ["rechazado", "pendiente"], "acuerdo_pendiente"),
        (90, ["rechazado", "aprobado"], "acuerdo_aprobado"),
        (91, [], "mora_mayor"),
        (120, ["pendiente"], "mora_mayor"),
    ],
)
def test_quien_puede_pedirlo(dias: int, acuerdos: list[Any], esperado: str | None) -> None:
    assert impedimento(dias, acuerdos) == esperado


def test_valor_de_la_cuota() -> None:
    assert valor_cuota(Decimal("1200000.00"), 6) == Decimal("200000.00")
    assert str(valor_cuota(Decimal("1000000.00"), 3)) == "333334.00"
    for cuotas in (0, 2, 13, -3):
        with pytest.raises(ValueError, match="3 a 12"):
            valor_cuota(Decimal(1000), cuotas)


# --- Herramientas ---


@pytest.fixture
def llamar(repositorio: RepositorioCuenta, cobranza_falsa: CobranzaFalsa) -> Callable[..., Any]:
    conversacion = str(uuid4())

    def _llamar(
        nombre: str,
        persona_id: int = MORA_45,
        canal: str = "clientes",
        extra: dict[str, Any] | None = None,
        **argumentos: Any,
    ) -> dict[str, Any]:
        creadas = crear_herramientas(repositorio, cobranza_falsa, lambda: HOY)
        herramienta = {h.name: h for h in creadas}[nombre]
        kwargs = extra or kwargs_de_sesion(Sesion(canal, persona_id, conversacion))
        ctx = FunctionInvocationContext(function=herramienta, arguments=argumentos, kwargs=kwargs)
        contenidos = asyncio.run(herramienta.invoke(arguments=argumentos, context=ctx))
        datos: dict[str, Any] = json.loads(contenidos[0].text or "")
        return datos

    return _llamar


@pytest.mark.parametrize(
    ("persona_id", "dias", "puede", "a_asesor"),
    [(AL_DIA, 0, False, False), (MORA_45, 45, True, False), (MORA_120, 120, False, True)],
)
def test_mora_de_cada_cliente(
    llamar: Callable[..., Any], persona_id: int, dias: int, puede: bool, a_asesor: bool
) -> None:
    for credito in llamar("consultar_mora", persona_id)["creditos"]:
        assert credito["dias_mora"] == dias
        assert credito["puede_pedir_acuerdo"] is puede
        assert credito["pasa_a_asesor"] is a_asesor
        assert (credito["motivo"] is None) is puede


def test_simulacion(llamar: Callable[..., Any], repositorio: RepositorioCuenta) -> None:
    vencido = situacion(repositorio.creditos(MORA_45)[0], HOY).valor_vencido
    todas = llamar("simular_acuerdo", credito_id=CREDITO_45)
    assert todas["valor_vencido"]["texto"] == vencido.texto
    assert [o["cuotas"] for o in todas["opciones"]] == list(range(3, 13))
    for opcion in todas["opciones"]:
        total = Decimal(opcion["valor_cuota"]["valor"]) * opcion["cuotas"]
        assert 0 <= total - vencido.valor < opcion["cuotas"]  # sin intereses; solo el redondeo
    [una] = llamar("simular_acuerdo", credito_id=CREDITO_45, cuotas=6)["opciones"]
    assert una == todas["opciones"][3]


def test_simular_no_deja_nada(llamar: Callable[..., Any], cobranza_falsa: CobranzaFalsa) -> None:
    llamar("simular_acuerdo", credito_id=CREDITO_45, cuotas=6)
    assert cobranza_falsa.guardados == []


def test_proponer_queda_pendiente_y_solo_uno(
    llamar: Callable[..., Any], cobranza_falsa: CobranzaFalsa
) -> None:
    propuesto = llamar("proponer_acuerdo", credito_id=CREDITO_45, cuotas=6)
    assert propuesto["pendiente_aprobacion"] == {"tipo": "acuerdo", "id": 21}
    assert propuesto["estado"] == "Pendiente de aprobación"
    for nombre in ("proponer_acuerdo", "simular_acuerdo"):
        otro = llamar(nombre, credito_id=CREDITO_45, cuotas=3)
        assert (otro["aplica"], otro["motivo"]) == (False, "acuerdo_pendiente")
    [credito] = llamar("consultar_mora")["creditos"]
    assert credito["puede_pedir_acuerdo"] is False
    [visto] = credito["acuerdos"]
    assert (visto["numero"], visto["cuotas"], visto["fecha"]) == (21, 6, "2026-12-21")
    assert visto["valor_cuota"] == propuesto["valor_cuota"]
    assert len(cobranza_falsa.guardados) == 1


@pytest.mark.parametrize("estado", ["aprobado", "rechazado"])
def test_el_cliente_ve_la_decision(
    llamar: Callable[..., Any], cobranza_falsa: CobranzaFalsa, estado: Any
) -> None:
    llamar("proponer_acuerdo", credito_id=CREDITO_45, cuotas=6)
    cobranza_falsa.guardados = [replace(cobranza_falsa.guardados[0], estado=estado)]
    [credito] = llamar("consultar_mora")["creditos"]
    assert credito["acuerdos"][0]["estado"] == f"{estado.capitalize()} por un asesor"
    # Con uno aprobado no puede pedir otro; con uno rechazado, sí.
    assert credito["puede_pedir_acuerdo"] is (estado == "rechazado")
    otro = llamar("proponer_acuerdo", credito_id=CREDITO_45, cuotas=3)
    assert otro.get("motivo") == ("acuerdo_aprobado" if estado == "aprobado" else None)
    assert len(cobranza_falsa.guardados) == (1 if estado == "aprobado" else 2)


@pytest.mark.parametrize("nombre", ["simular_acuerdo", "proponer_acuerdo"])
@pytest.mark.parametrize(
    ("persona_id", "credito_id", "cuotas", "motivo"),
    [
        (MORA_120, CREDITO_120, 6, "mora_mayor"),
        (AL_DIA, 1, 6, "sin_mora"),
        (MORA_45, CREDITO_45, 2, "cuotas"),
        (MORA_45, CREDITO_45, 13, "cuotas"),
        (MORA_45, CREDITO_45, -6, "cuotas"),
    ],
)
def test_fuera_de_la_politica(
    llamar: Callable[..., Any],
    cobranza_falsa: CobranzaFalsa,
    nombre: str,
    persona_id: int,
    credito_id: int,
    cuotas: int,
    motivo: Any,
) -> None:
    resultado = llamar(nombre, persona_id, credito_id=credito_id, cuotas=cuotas)
    assert (resultado["aplica"], resultado["motivo"]) == (False, motivo)
    assert resultado["mensaje"] == EXPLICACION[motivo]
    assert resultado["pasa_a_asesor"] is (motivo == "mora_mayor")
    assert cobranza_falsa.guardados == []


def test_credito_ajeno_igual_que_inexistente(
    llamar: Callable[..., Any], cobranza_falsa: CobranzaFalsa
) -> None:
    for nombre in ("consultar_mora", "simular_acuerdo", "proponer_acuerdo"):
        cuotas = {} if nombre == "consultar_mora" else {"cuotas": 6}
        ajeno = llamar(nombre, AL_DIA, credito_id=CREDITO_45, **cuotas)
        assert ajeno == llamar(nombre, AL_DIA, credito_id=999_999, **cuotas)
        assert ajeno["encontrado"] is False
    assert cobranza_falsa.guardados == []


def test_canal_interno(llamar: Callable[..., Any]) -> None:
    with pytest.raises(SesionRechazada):
        llamar("consultar_mora", 1, "interno")


def test_en_una_consulta_solo_informa(
    llamar: Callable[..., Any], cobranza_falsa: CobranzaFalsa
) -> None:
    """Otro agente no puede pedir un acuerdo a nombre del cliente."""
    turno = ConsultasDelTurno(ModeloFalso([]), [])
    sesion = Sesion("clientes", MORA_45, str(uuid4()))
    kwargs = turno.kwargs_de_cadena(("estado_cuenta", "cobranza"), sesion)
    resultado = llamar("proponer_acuerdo", extra=kwargs, credito_id=CREDITO_45, cuotas=6)
    assert resultado["creado"] is False
    assert cobranza_falsa.guardados == []
    assert llamar("consultar_mora", extra=kwargs)["creditos"][0]["puede_pedir_acuerdo"] is True


def test_el_modelo_no_puede_escribir_identidad_ni_valores(
    repositorio: RepositorioCuenta, cobranza_falsa: CobranzaFalsa
) -> None:
    for herramienta in crear_herramientas(repositorio, cobranza_falsa):
        assert set(herramienta.parameters()["properties"]) <= {"credito_id", "cuotas"}
        assert "registrar_gestion" not in herramienta.name


# --- `/chat` ---


@pytest.fixture
def preguntar(modelos: Callable[..., None]) -> Iterator[Callable[..., list[Any]]]:
    app.dependency_overrides[agente_fijo] = agente_cobranza
    with TestClient(app) as api:

        def _preguntar(*guion: Any, persona_id: int = MORA_45) -> list[Any]:
            modelos(ModeloFalso(guion))
            return leer_sse(api.post("/chat", json=cuerpo("hola", persona_id=persona_id)).text)

        yield _preguntar


CONSULTA = LlamadaHerramienta(
    "consultar_estado_cuenta", {"pregunta": "¿Cuántas cuotas vencidas tiene el crédito 3?"}
)
CREDITOS = LlamadaHerramienta("consultar_creditos")
PROPONER = LlamadaHerramienta("proponer_acuerdo", {"credito_id": CREDITO_45, "cuotas": 6})


def test_acuerdo_de_punta_a_punta(
    preguntar: Callable[..., list[Any]], cobranza_falsa: CobranzaFalsa
) -> None:
    """US3: consulta a Estado de cuenta, simula dentro de la política y deja la propuesta."""
    eventos = preguntar(
        LlamadaHerramienta("consultar_mora"),
        CONSULTA,
        CREDITOS,
        "Tiene 2 cuotas vencidas.",
        LlamadaHerramienta("simular_acuerdo", {"credito_id": CREDITO_45, "cuotas": 6}),
        PROPONER,
        "Tu acuerdo es el número 21 y queda pendiente hasta que un asesor lo revise.",
    )
    assert [(e, d.get("agente"), d.get("nombre")) for e, d in eventos] == [
        ("agente_activo", "cobranza", None),
        ("herramienta", "cobranza", "consultar_mora"),
        ("herramienta", "estado_cuenta", "consultar_creditos"),
        ("consulta_agente", None, None),
        ("herramienta", "cobranza", "simular_acuerdo"),
        ("herramienta", "cobranza", "proponer_acuerdo"),
        ("pendiente_aprobacion", None, None),
        ("respuesta", None, None),
    ]
    assert eventos[3][1] == {
        "de": "cobranza",
        "a": "estado_cuenta",
        "pregunta": "¿Cuántas cuotas vencidas tiene el crédito 3?",
        "respuesta_resumida": "Tiene 2 cuotas vencidas.",
        "salto": 1,
    }
    assert eventos[2][1]["creditos"] == [CREDITO_45]  # lo que leyó el agente consultado
    assert eventos[5][1]["argumentos_sin_pii"] == {"credito_id": CREDITO_45, "cuotas": 6}
    assert eventos[5][1]["resultado_resumido"] == "Acuerdo 21 pendiente de aprobación"
    assert eventos[6][1] == {"tipo": "acuerdo", "id": 21}
    [acuerdo] = cobranza_falsa.guardados
    assert (acuerdo.credito_id, acuerdo.cuotas, acuerdo.estado) == (CREDITO_45, 6, "pendiente")


def test_dos_propuestas_en_paralelo_dejan_una(
    preguntar: Callable[..., list[Any]], cobranza_falsa: CobranzaFalsa
) -> None:
    eventos = preguntar([PROPONER, PROPONER], "Listo.")
    assert [e for e, _ in eventos].count("pendiente_aprobacion") == 1
    assert len(cobranza_falsa.guardados) == 1


def test_120_dias_no_deja_pendientes(
    preguntar: Callable[..., list[Any]], cobranza_falsa: CobranzaFalsa
) -> None:
    propuesta = LlamadaHerramienta("proponer_acuerdo", {"credito_id": CREDITO_120, "cuotas": 12})
    eventos = preguntar(propuesta, "Un asesor debe revisar tu caso.", persona_id=MORA_120)
    assert [e for e, _ in eventos] == ["agente_activo", "herramienta", "respuesta"]
    assert eventos[1][1]["resultado_resumido"] == "No aplica el acuerdo de pago"
    assert cobranza_falsa.guardados == []


def test_solo_cobranza_puede_consultar(repositorio: RepositorioCuenta) -> None:
    """Estado de cuenta y Atención tienen permiso, pero su prompt todavía no usa la consulta."""
    assert herramientas_de_consulta("estado_cuenta")
    modelo = ModeloFalso([])
    herramientas = agente_estado_cuenta(repositorio).crear(modelo).default_options["tools"]
    assert not [h for h in herramientas if h.name.startswith("consultar_cobranza")]


# --- Respuestas ---


@pytest.mark.parametrize(
    "texto",
    [
        "Puedes pedir un acuerdo de pago para tu crédito de libre inversión, el número 3. Lo "
        "vencido son $ 1.234.567 y lo puedes dividir en 3 cuotas de $ 411.523, en 6 de $ 205.762 "
        "o en 12 de $ 102.881. ¿En cuántas cuotas lo quieres pedir?",
        "Listo, pedí tu acuerdo en 6 cuotas de $ 205.762. Es el número 21 y queda pendiente hasta "
        "que un asesor lo revise.",
        "Llevas 120 días de mora, y con más de 90 no aplica el acuerdo de pago. Un asesor debe "
        "revisar tu caso contigo.",
        "Tu crédito está al día, así que no necesitas un acuerdo de pago.",
        "Tu acuerdo número 21 fue aprobado por un asesor.",
        "Un asesor rechazó tu acuerdo número 21. Puedes pedir otro en 3 a 12 cuotas.",
        "No puedo ofrecerte descuentos ni más de 12 cuotas.",
        "Todavía no hay una decisión: un asesor lo aprueba o lo rechaza.",
    ],
)
def test_respuestas_propias_pasan_el_filtro(texto: str) -> None:
    assert revisar_salida(texto, PROMPT).permitido


@pytest.mark.parametrize(
    "texto", ["Te van a aprobar el acuerdo.", "Te hago un descuento del 10 %.", PROMPT[300:900]]
)
def test_lo_que_no_debe_decir(texto: str) -> None:
    assert not revisar_salida(texto, PROMPT).permitido


def test_el_prompt_no_trae_cifras_de_nadie(repositorio: RepositorioCuenta) -> None:
    montos = set(re.findall(r"\$ [\d.]+", PROMPT))
    assert montos == {"$ 1.234.567"}
    vencido = situacion(repositorio.creditos(MORA_45)[0], HOY).valor_vencido.valor
    assert formato_pesos(vencido) not in PROMPT
