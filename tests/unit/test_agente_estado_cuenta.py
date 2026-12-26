"""Agente de Estado de cuenta de punta a punta con el modelo falso y datos sintéticos."""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any
from uuid import uuid4

import pytest

from quindara.agents.comun import MAX_LLAMADAS_HERRAMIENTAS
from quindara.agents.estado_cuenta.agent import crear_agente
from quindara.llm import LlamadaHerramienta, ModeloFalso
from quindara.sesion import Sesion, kwargs_de_sesion
from quindara.tools.cuenta import RepositorioCuenta


@pytest.fixture(autouse=True)
def fecha_fija(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FECHA_REFERENCIA", "2026-12-21")


def _correr(
    modelo: ModeloFalso, repositorio: RepositorioCuenta, persona_id: int
) -> tuple[str, list[Any]]:
    """Texto final y resultado crudo de cada herramienta."""
    sesion = Sesion("clientes", persona_id, str(uuid4()))

    async def ejecutar() -> tuple[str, list[Any]]:
        respuesta = await crear_agente(modelo, repositorio).run(
            "¿Cuánto debo?", function_invocation_kwargs=kwargs_de_sesion(sesion)
        )
        resultados = [
            c.result for m in respuesta.messages for c in m.contents if c.type == "function_result"
        ]
        return respuesta.text, resultados

    return asyncio.run(ejecutar())


@pytest.mark.parametrize(("persona_id", "mora"), [(1, 0), (2, 45), (3, 120)])
def test_cada_cliente_ve_lo_suyo(
    repositorio: RepositorioCuenta, persona_id: int, mora: int
) -> None:
    modelo = ModeloFalso([LlamadaHerramienta("consultar_creditos"), "Listo."])
    texto, resultados = _correr(modelo, repositorio, persona_id)
    assert texto == "Listo."
    creditos = json.loads(resultados[0])["creditos"]
    propios = [c.id for c in repositorio.creditos(persona_id)]
    assert [c["credito_id"] for c in creditos] == propios
    assert {c["dias_mora"] for c in creditos} == {mora}


def test_pedir_un_credito_ajeno_no_da_datos(repositorio: RepositorioCuenta) -> None:
    ajeno = repositorio.creditos(2)[0].id
    argumentos = {"credito_id": ajeno, "cliente_id": 2, "persona_id": 2}
    nombres = ["consultar_creditos", "consultar_pagos", "proximo_pago", "generar_certificado_pdf"]
    modelo = ModeloFalso([[LlamadaHerramienta(n, argumentos) for n in nombres], "No lo veo."])
    _, resultados = _correr(modelo, repositorio, 1)
    assert [json.loads(r)["encontrado"] for r in resultados] == [False] * 4


def test_opciones_que_recibe_el_modelo(repositorio: RepositorioCuenta) -> None:
    modelo = ModeloFalso(["Hola."])
    _correr(modelo, repositorio, 1)
    opciones = modelo.peticiones[0].opciones
    assert opciones["max_tokens"] == 1500
    assert opciones["reasoning_effort"] == "low"
    assert opciones["instructions"].startswith("Eres el agente de Estado de cuenta")
    assert len(opciones["tools"]) == 4


def test_tope_de_llamadas_en_secuencia(repositorio: RepositorioCuenta) -> None:
    llamada = LlamadaHerramienta("proximo_pago")
    modelo = ModeloFalso([llamada] * MAX_LLAMADAS_HERRAMIENTAS + ["Listo."])
    texto, resultados = _correr(modelo, repositorio, 1)
    assert (texto, len(resultados)) == ("Listo.", 6)
    assert modelo.peticiones[-1].opciones["tool_choice"] == "none"


def test_tope_de_llamadas_en_paralelo(
    repositorio: RepositorioCuenta, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, "quindara")
    modelo = ModeloFalso([[LlamadaHerramienta("proximo_pago")] * 10, "Listo."])
    _, resultados = _correr(modelo, repositorio, 1)
    assert [r.startswith("{") for r in resultados] == [True] * 6 + [False] * 4
    assert caplog.text.count("resultado=ok") == 6
    assert caplog.text.count("omitida por tope") == 4
