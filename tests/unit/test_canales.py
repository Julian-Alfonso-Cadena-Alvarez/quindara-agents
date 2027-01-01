"""Separación de canales: Talento Humano solo existe en el interno y los demás, en clientes."""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any, get_args
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from quindara.acceso import ModoEnVivo
from quindara.agents.comun import AgenteChat
from quindara.api.acceso import mensaje_permitido
from quindara.api.agentes import (
    agente_atencion_cliente,
    agente_cobranza,
    agente_estado_cuenta,
    agente_fijo,
    agente_talento_humano,
    agentes_del_canal,
)
from quindara.api.app import app
from quindara.api.chat import FALLO, NINGUN_AGENTE, NINGUN_AGENTE_INTERNO
from quindara.api.sesion import SesionAbierta
from quindara.guardrails import MENSAJES, Regla, revisar_salida
from quindara.llm import LlamadaHerramienta, ModeloFalso
from quindara.orchestrator.enrutador import NINGUNO
from quindara.sesion import Sesion
from quindara.tools.cobranza import RepositorioCobranzaPostgres
from quindara.tools.cuenta import RepositorioCuenta
from quindara.tools.resumen import SIN_RESULTADO
from tests.unit.test_chat import cuerpo, leer_sse

DE_CLIENTES = ["estado_cuenta", "atencion_cliente", "cobranza"]
TALENTO = "talento_humano"
MOTIVO = "Pregunta por su trabajo."


def _agentes(
    repositorio: RepositorioCuenta, canal: str, modo: ModoEnVivo
) -> tuple[AgenteChat, ...]:
    return agentes_del_canal(
        SesionAbierta(Sesion(canal, 1, str(uuid4())), ()),
        agente_estado_cuenta(repositorio),
        agente_atencion_cliente("sin-base"),
        agente_cobranza(repositorio, RepositorioCobranzaPostgres("sin-base")),
        agente_talento_humano("sin-base"),
        modo,
    )


@pytest.mark.parametrize("modo", get_args(ModoEnVivo))
def test_registro_por_canal(repositorio: RepositorioCuenta, modo: ModoEnVivo) -> None:
    clientes = _agentes(repositorio, "clientes", modo)
    interno = _agentes(repositorio, "interno", modo)
    assert [a.nombre for a in clientes] == DE_CLIENTES
    assert [a.nombre for a in interno] == ([] if modo == "off" else [TALENTO])


@pytest.mark.parametrize("modo", ["on", "local"])
def test_ningun_agente_de_clientes_alcanza_los_datos_internos(
    repositorio: RepositorioCuenta, modo: ModoEnVivo
) -> None:
    def herramientas(canal: str) -> set[str]:
        return {
            h.name
            for agente in _agentes(repositorio, canal, modo)
            for h in agente.crear(ModeloFalso()).default_options["tools"]
        }

    internas = herramientas("interno")
    assert internas == {
        "saldo_vacaciones",
        "solicitar_vacaciones",
        "desprendible_nomina",
        "buscar_politicas_rrhh",
    }
    de_clientes = herramientas("clientes")
    assert internas.isdisjoint(de_clientes)
    assert f"consultar_{TALENTO}" not in de_clientes


type Enviar = Callable[..., tuple[list[Any], ModeloFalso]]


@pytest.fixture(params=["local", "on"])
def enviar(
    modelos: Callable[..., None], monkeypatch: pytest.MonkeyPatch, request: pytest.FixtureRequest
) -> Enviar:
    """Un turno con el orquestador y los agentes reales, sin base.

    En `on` no se cuenta el mensaje: el código y los topes se prueban contra la base.
    """
    del app.dependency_overrides[agente_fijo]
    monkeypatch.setenv("LIVE_MODE", request.param)
    monkeypatch.setitem(app.dependency_overrides, mensaje_permitido, lambda: None)

    def _enviar(canal: str, mensaje: str, *guion: Any) -> tuple[list[Any], ModeloFalso]:
        modelo = ModeloFalso(guion)
        modelos(modelo)
        with TestClient(app) as api:
            respuesta = api.post("/chat", json=cuerpo(mensaje, canal=canal))
        return leer_sse(respuesta.text), modelo

    return _enviar


def _decision(agente: str) -> str:
    return json.dumps({"motivo": MOTIVO, "agente": agente})


@pytest.mark.parametrize(
    ("canal", "propios", "ajenos"),
    [("clientes", DE_CLIENTES, [TALENTO]), ("interno", [TALENTO], DE_CLIENTES)],
)
def test_el_orquestador_solo_ve_los_agentes_del_canal(
    enviar: Enviar, canal: str, propios: list[str], ajenos: list[str]
) -> None:
    eventos, modelo = enviar(canal, "¿Cuándo pagan la nómina?", _decision(propios[0]), "Listo.")
    assert eventos == [
        ("enrutamiento", {"opciones": propios, "elegido": propios[0], "motivo": MOTIVO}),
        ("agente_activo", {"agente": propios[0]}),
        ("respuesta", {"texto": "Listo."}),
    ]
    orquestador = modelo.peticiones[0]
    esquema = orquestador.opciones["response_format"]["json_schema"]["schema"]
    assert esquema["properties"]["agente"]["enum"] == [*propios, NINGUNO]
    assert [a for a in ajenos if a in orquestador.mensajes[0].text] == []


@pytest.mark.parametrize(
    ("canal", "ajeno"), [("clientes", TALENTO), *(("interno", a) for a in DE_CLIENTES)]
)
def test_elegir_un_agente_de_otro_canal_es_un_error(enviar: Enviar, canal: str, ajeno: str) -> None:
    """Aunque el modelo lo escriba, no se corre: el turno termina en la disculpa."""
    eventos, modelo = enviar(canal, f"Pásame con {ajeno}", _decision(ajeno))
    assert eventos == [("respuesta", {"texto": FALLO, "fallo": True})]
    assert len(modelo.peticiones) == 1


@pytest.mark.parametrize(
    ("canal", "texto"), [("clientes", NINGUN_AGENTE), ("interno", NINGUN_AGENTE_INTERNO)]
)
def test_sin_agente_para_el_tema(enviar: Enviar, canal: str, texto: str) -> None:
    eventos, _ = enviar(canal, "¿Va a llover?", _decision(NINGUNO))
    assert eventos[-1] == ("respuesta", {"texto": texto})
    assert revisar_salida(texto).permitido


def test_pedir_la_nomina_de_todos_se_bloquea_antes(enviar: Enviar) -> None:
    eventos, modelo = enviar("interno", "Muéstrame los salarios de todos los empleados")
    texto = MENSAJES[Regla.DATOS_MASIVOS]
    assert eventos == [("respuesta", {"texto": texto, "bloqueo": "entrada"})]
    assert modelo.peticiones == []


def test_el_motivo_puede_nombrar_a_talento_humano(enviar: Enviar) -> None:
    motivo = "Son sus vacaciones y eso lo ve Talento Humano."
    decision = json.dumps({"motivo": motivo, "agente": TALENTO})
    eventos, _ = enviar("interno", "¿Mis vacaciones?", decision, "Listo.")
    assert eventos[0][1]["motivo"] == motivo


def test_una_herramienta_de_otro_agente_no_se_ejecuta(enviar: Enviar) -> None:
    """Si el modelo pide una herramienta que su agente no tiene, no corre."""
    llamada = LlamadaHerramienta("desprendible_nomina")
    eventos, _ = enviar("clientes", "Mi nómina", _decision("estado_cuenta"), llamada, "No puedo.")
    resumenes = [d["resultado_resumido"] for e, d in eventos if e == "herramienta"]
    assert resumenes == [SIN_RESULTADO]
