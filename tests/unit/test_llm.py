"""Clientes de modelo: fábrica, clave protegida y agente completo con el modelo falso. Sin red."""

from __future__ import annotations

import asyncio
import json
import logging
from pathlib import Path
from typing import Annotated, Any

import httpx2
import pytest
from agent_framework import Agent, AgentResponse, Message, tool
from agent_framework.openai import OpenAIChatCompletionClient

from quindara import config as modulo_config
from quindara.config import ConfigLLM, ErrorConfiguracion, cargar_config_llm, leer_env
from quindara.llm import GuionAgotado, LlamadaHerramienta, ModeloFalso, crear_cliente
from quindara.llm.compatible import ESPERA, REINTENTOS, crear_cliente_compatible

CLAVE = "clave-secreta-de-prueba"
URL = "https://modelo.invalid/v1/"
ENTORNO = {
    "LLM_PROVIDER": "openai_compatible",
    "LLM_BASE_URL": URL,
    "LLM_API_KEY": CLAVE,
    "LLM_MODEL": "modelo-x",
}


@pytest.fixture(autouse=True)
def entorno_aislado(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """Ni el `.env` real ni las variables del equipo entran en estas pruebas."""
    monkeypatch.setattr(modulo_config, "RAIZ", tmp_path)
    for nombre in ENTORNO:
        monkeypatch.delenv(nombre, raising=False)


@tool
def sumar(a: Annotated[int, "Primer número"], b: Annotated[int, "Segundo número"]) -> str:
    """Suma dos números."""
    return f"total={a + b}"


def correr(agente: Agent[Any], texto: str) -> AgentResponse[Any]:
    async def ejecutar() -> AgentResponse[Any]:
        return await agente.run(texto)

    return asyncio.run(ejecutar())


# --- Configuración y fábrica ---


def test_cambio_de_proveedor_solo_por_entorno(monkeypatch: pytest.MonkeyPatch) -> None:
    for nombre, valor in ENTORNO.items():
        monkeypatch.setenv(nombre, valor)
    real = crear_cliente()
    assert isinstance(real, OpenAIChatCompletionClient)
    assert real.model == "modelo-x"
    assert real.service_url() == URL

    monkeypatch.setenv("LLM_PROVIDER", "falso")
    assert isinstance(crear_cliente(), ModeloFalso)


def test_el_entorno_manda_sobre_env_salvo_vacio(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    (tmp_path / ".env").write_text(
        "\n".join(f"{nombre}={valor}" for nombre, valor in ENTORNO.items()), encoding="utf-8"
    )
    monkeypatch.setenv("LLM_MODEL", "modelo-y")
    monkeypatch.setenv("LLM_API_KEY", "")
    config = cargar_config_llm()
    assert (config.modelo, config.api_key) == ("modelo-y", CLAVE)


def test_leer_env_comentarios_comillas_y_export(tmp_path: Path) -> None:
    ruta = tmp_path / "prueba.env"
    ruta.write_text("# nota\nA=1\nexport B = 'dos'\nC=\nsin igual\n", encoding="utf-8")
    assert leer_env(ruta) == {"A": "1", "B": "dos", "C": ""}


@pytest.mark.parametrize("falta", ["LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL"])
def test_error_si_falta_una_variable(falta: str) -> None:
    with pytest.raises(ErrorConfiguracion, match=falta) as error:
        cargar_config_llm(ENTORNO | {falta: "  "})
    assert CLAVE not in str(error.value)


@pytest.mark.parametrize("proveedor", ["", "otro"])
def test_error_si_el_proveedor_no_es_valido(proveedor: str) -> None:
    with pytest.raises(ErrorConfiguracion, match="LLM_PROVIDER") as error:
        cargar_config_llm(ENTORNO | {"LLM_PROVIDER": proveedor})
    assert CLAVE not in str(error.value)


@pytest.mark.parametrize("mala", [f"{CLAVE}\nX", f"{CLAVE} X", f"{CLAVE}ñ"])
def test_clave_con_caracteres_invalidos_no_se_filtra(mala: str) -> None:
    with pytest.raises(ErrorConfiguracion, match="LLM_API_KEY") as error:
        cargar_config_llm(ENTORNO | {"LLM_API_KEY": mala})
    assert CLAVE not in repr(error.value)


def test_la_clave_no_sale_en_repr_ni_al_serializar() -> None:
    config = cargar_config_llm(ENTORNO)
    cliente = crear_cliente(config)
    for texto in (repr(config), str(config), repr(cliente), str(cliente), cliente.to_json()):
        assert CLAVE not in texto


# --- Cliente real contra un transporte simulado ---


def _cliente_simulado(manejador: Any) -> OpenAIChatCompletionClient[Any]:
    cliente = crear_cliente(cargar_config_llm(ENTORNO))
    assert isinstance(cliente, OpenAIChatCompletionClient)
    cliente.client = cliente.client.with_options(
        http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(manejador)), max_retries=0
    )
    return cliente


def test_la_clave_no_sale_en_errores_ni_logs(caplog: pytest.LogCaptureFixture) -> None:
    def rechazar(peticion: httpx2.Request) -> httpx2.Response:
        assert peticion.headers["authorization"] == f"Bearer {CLAVE}"
        return httpx2.Response(401, json={"error": {"message": "API key not valid"}})

    caplog.set_level(logging.DEBUG)
    with pytest.raises(Exception, match="API key not valid") as error:
        correr(Agent(_cliente_simulado(rechazar)), "hola")
    assert CLAVE not in repr(error.value) + str(error.value) + repr(error.value.__cause__)
    assert CLAVE not in caplog.text


@pytest.mark.parametrize("streaming", [False, True])
def test_la_firma_de_gemini_vuelve_con_la_llamada(streaming: bool) -> None:
    firma = {"google": {"thought_signature": "firma-1"}}
    cuerpos: list[dict[str, Any]] = []

    def responder(peticion: httpx2.Request) -> httpx2.Response:
        assert str(peticion.url) == f"{URL}chat/completions"
        cuerpos.append(json.loads(peticion.content))
        if len(cuerpos) == 1:
            funcion = {"name": "sumar", "arguments": '{"a": 2, "b": 3}'}
            llamadas = [
                {"index": 0, "id": "c1", "type": "function", "function": funcion}
                | {"extra_content": firma},
                {"index": 1, "id": "c2", "type": "function", "function": funcion},
            ]
            mensaje: dict[str, Any] = {"role": "assistant", "tool_calls": llamadas}
            fin = "tool_calls"
        else:
            mensaje, fin = {"role": "assistant", "content": "Son 5"}, "stop"
        base = {"id": f"r{len(cuerpos)}", "created": 0, "model": "modelo-x"}
        if not streaming:
            opcion = {"index": 0, "message": mensaje, "finish_reason": fin}
            return httpx2.Response(
                200, json=base | {"object": "chat.completion", "choices": [opcion]}
            )
        opcion = {"index": 0, "delta": mensaje, "finish_reason": fin}
        dato = json.dumps(base | {"object": "chat.completion.chunk", "choices": [opcion]})
        return httpx2.Response(
            200,
            text=f"data: {dato}\n\ndata: [DONE]\n\n",
            headers={"content-type": "text/event-stream"},
        )

    agente = Agent(_cliente_simulado(responder), tools=[sumar])

    async def ejecutar() -> str:
        if streaming:
            return (await agente.run("2+3", stream=True).get_final_response()).text
        return (await agente.run("2+3")).text

    assert asyncio.run(ejecutar()) == "Son 5"
    asistente = next(m for m in cuerpos[1]["messages"] if m["role"] == "assistant")
    primera, segunda = asistente["tool_calls"]
    assert primera["extra_content"] == firma
    assert "extra_content" not in segunda


# --- Modelo falso ---


def test_agente_con_modelo_falso_llama_la_herramienta() -> None:
    modelo = ModeloFalso([LlamadaHerramienta("sumar", {"a": 2, "b": 3}), "El total es 5."])
    agente = Agent(modelo, instructions="Eres una calculadora.", tools=[sumar])

    respuesta = correr(agente, "¿Cuánto es 2 + 3?")

    assert respuesta.text == "El total es 5."
    primera, segunda = modelo.peticiones
    assert primera.mensajes[-1].text == "¿Cuánto es 2 + 3?"
    assert primera.opciones["instructions"] == "Eres una calculadora."
    assert [t.name for t in primera.opciones["tools"]] == ["sumar"]
    assert not primera.streaming
    resultado = segunda.mensajes[-1].contents[0]
    assert (resultado.type, resultado.call_id) == ("function_result", "llamada-1-1")
    assert resultado.result == "total=5"


def test_agente_con_modelo_falso_en_streaming() -> None:
    texto = "El total\nes  5. "
    modelo = ModeloFalso([LlamadaHerramienta("sumar", {"a": 2, "b": 3}), texto])
    agente = Agent(modelo, tools=[sumar])

    async def ejecutar() -> tuple[list[str], list[str], str]:
        tipos: list[str] = []
        textos: list[str] = []
        flujo = agente.run("2 + 3", stream=True)
        async for fragmento in flujo:
            tipos += [c.type for c in fragmento.contents]
            if fragmento.text:
                textos.append(fragmento.text)
        return tipos, textos, (await flujo.get_final_response()).text

    tipos, textos, final = asyncio.run(ejecutar())

    assert tipos[:2] == ["function_call", "function_result"]
    assert set(tipos[2:]) == {"text"}
    assert len(textos) > 1
    assert "".join(textos) == final == texto
    assert [p.streaming for p in modelo.peticiones] == [True, True]


def test_llamadas_en_paralelo() -> None:
    llamadas = [LlamadaHerramienta("sumar", {"a": n, "b": 1}) for n in (1, 2)]
    modelo = ModeloFalso([llamadas, "Listo."])
    correr(Agent(modelo, tools=[sumar]), "suma")
    resultados = [
        c.result
        for m in modelo.peticiones[1].mensajes
        for c in m.contents
        if c.type == "function_result"
    ]
    assert resultados == ["total=2", "total=3"]


def test_guion_agotado() -> None:
    agente = Agent(ModeloFalso([]))
    with pytest.raises(GuionAgotado):
        correr(agente, "hola")


def test_falso_desde_la_fabrica_responde_siempre() -> None:
    agente = Agent(crear_cliente(ConfigLLM(proveedor="falso")))
    textos = {correr(agente, "hola").text for _ in range(2)}
    assert textos == {"Respuesta del modelo falso."}


async def _intentos_con_503() -> int:
    intentos = 0

    def caido(_: httpx2.Request) -> httpx2.Response:
        nonlocal intentos
        intentos += 1
        return httpx2.Response(503, headers={"retry-after": "0"})

    cliente = crear_cliente_compatible(ConfigLLM("openai_compatible", URL, "modelo-x", CLAVE))
    try:
        assert cliente.client.timeout == ESPERA
        cliente.client = cliente.client.with_options(
            http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(caido))
        )
        with pytest.raises(Exception, match="503"):
            await cliente.get_response([Message("user", ["hola"])])
    finally:
        await cliente.close()
    return intentos


def test_espera_y_un_solo_reintento() -> None:
    assert asyncio.run(_intentos_con_503()) == 1 + REINTENTOS
