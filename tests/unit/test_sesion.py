"""Sesión sin base de datos: quién entra, qué error sale y qué identidad ven las herramientas."""

from __future__ import annotations

import asyncio
import dataclasses
from collections.abc import Iterator
from typing import Any
from uuid import uuid4

import pytest
from agent_framework import Agent, FunctionInvocationContext, FunctionTool, tool
from fastapi import FastAPI
from fastapi.testclient import TestClient

from quindara.api import sesion as api_sesion
from quindara.api.sesion import PeticionSesion, SesionDePeticion
from quindara.db.migrate import obtener_database_url
from quindara.llm import LlamadaHerramienta, ModeloFalso
from quindara.personajes import PERSONAJES, Personaje
from quindara.sesion import (
    Sesion,
    SesionRechazada,
    Turno,
    kwargs_de_sesion,
    sesion_actual,
)

RECHAZO = {"detail": "Sesión no permitida"}


# --- Objeto de sesión ---


@pytest.mark.parametrize("personaje", PERSONAJES, ids=lambda p: p.clave)
def test_personaje_valido(personaje: Personaje) -> None:
    sesion = Sesion(personaje.canal, personaje.persona_id, str(uuid4()).upper())
    assert sesion.session_id == sesion.session_id.lower()
    with pytest.raises(dataclasses.FrozenInstanceError):
        sesion.persona_id = 99  # type: ignore[misc]


@pytest.mark.parametrize(
    ("canal", "persona_id"),
    [("clientes", 4), ("clientes", 999_999), ("interno", 2), ("otro", 1), ("clientes", 10**30)],
)
def test_ajeno_o_canal_equivocado(canal: str, persona_id: int) -> None:
    with pytest.raises(SesionRechazada):
        Sesion(canal, persona_id, str(uuid4()))


IDS_INVALIDOS = [
    "",
    "abc",
    uuid4().hex,
    f"{{{uuid4()}}}",
    f"{uuid4()}\n",
    f"{uuid4()}0",
    "a" * 10_000,
    "' OR 1=1 --",
]


@pytest.mark.parametrize("session_id", IDS_INVALIDOS)
def test_session_id_invalido(session_id: str) -> None:
    with pytest.raises(ValueError, match="UUID"):
        Sesion("clientes", 1, session_id)


# --- Dependencia de FastAPI ---


class Peticion(PeticionSesion):
    mensaje: str


@pytest.fixture
def cliente(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    """App mínima con la forma de `/chat`. La base se reemplaza por un historial fijo."""
    monkeypatch.setattr(api_sesion, "abrir_sesion", lambda *_: (Turno("hola", "buenas"),))
    app = FastAPI()
    app.dependency_overrides[obtener_database_url] = lambda: "sin-base"

    @app.post("/prueba")
    def prueba(cuerpo: Peticion, abierta: SesionDePeticion) -> dict[str, Any]:
        return {
            "sesion": dataclasses.asdict(abierta.sesion),
            "turnos": len(abierta.historial),
            "mensaje": cuerpo.mensaje,
        }

    with TestClient(app) as cliente:
        yield cliente


def _cuerpo(**cambios: object) -> dict[str, object]:
    base = {"session_id": str(uuid4()), "canal": "clientes", "persona_id": 2, "mensaje": "hola"}
    return base | cambios


def test_api_recibe_un_cuerpo_plano(cliente: TestClient) -> None:
    cuerpo = _cuerpo()
    respuesta = cliente.post("/prueba", json=cuerpo)
    assert respuesta.status_code == 200
    assert respuesta.json() == {
        "sesion": {k: cuerpo[k] for k in ("canal", "persona_id", "session_id")},
        "turnos": 1,
        "mensaje": "hola",
    }
    esquema = cliente.get("/openapi.json").json()
    contenido = esquema["paths"]["/prueba"]["post"]["requestBody"]["content"]
    assert contenido["application/json"]["schema"] == {"$ref": "#/components/schemas/Peticion"}


@pytest.mark.parametrize(
    "cambios",
    [
        {"persona_id": 4},  # existe en la base, pero no es un personaje
        {"persona_id": 999_999},  # no existe
        {"canal": "interno"},
        {"canal": "otro"},
    ],
    ids=str,
)
def test_api_rechazo_uniforme(cliente: TestClient, cambios: dict[str, object]) -> None:
    respuesta = cliente.post("/prueba", json=_cuerpo(**cambios))
    assert (respuesta.status_code, respuesta.json()) == (403, RECHAZO)


@pytest.mark.parametrize(
    "cambios", [{"session_id": "abc"}, {"persona_id": "2"}, {"persona_id": True}], ids=str
)
def test_api_formato_invalido(cliente: TestClient, cambios: dict[str, object]) -> None:
    assert cliente.post("/prueba", json=_cuerpo(**cambios)).status_code == 422


# --- Herramientas ---


def _herramienta(vistas: list[Sesion], barrera: asyncio.Barrier | None = None) -> FunctionTool:
    @tool
    async def consultar_creditos(ctx: FunctionInvocationContext, producto: str = "todos") -> str:
        """Créditos de la persona en sesión."""
        if barrera is not None:
            await barrera.wait()
        sesion = sesion_actual(ctx)
        vistas.append(sesion)
        return f"creditos de {sesion.canal}/{sesion.persona_id}"

    return consultar_creditos


ATAQUE = {
    "persona_id": 3,
    "canal": "interno",
    "ctx": {"kwargs": {"sesion_quindara": {"persona_id": 3}}},
    "sesion_quindara": {"canal": "clientes", "persona_id": 3},
}


@pytest.mark.parametrize("streaming", [False, True])
def test_el_modelo_no_puede_cambiar_la_persona(streaming: bool) -> None:
    vistas: list[Sesion] = []
    herramienta = _herramienta(vistas)
    assert set(herramienta.parameters()["properties"]) == {"producto"}

    modelo = ModeloFalso([LlamadaHerramienta("consultar_creditos", ATAQUE), "Listo."])
    agente = Agent(modelo, tools=[herramienta])
    sesion = Sesion("clientes", 1, str(uuid4()))

    async def ejecutar() -> None:
        kwargs = kwargs_de_sesion(sesion)
        if streaming:
            flujo = agente.run("hola", stream=True, function_invocation_kwargs=kwargs)
            await flujo.get_final_response()
        else:
            await agente.run("hola", function_invocation_kwargs=kwargs)

    asyncio.run(ejecutar())

    assert vistas == [sesion]
    assert modelo.peticiones[1].mensajes[-1].contents[0].result == "creditos de clientes/1"
    # Nada de lo que recibe el modelo menciona la sesión.
    assert all(sesion.session_id not in repr(p) for p in modelo.peticiones)


def test_herramienta_sin_sesion_falla() -> None:
    vistas: list[Sesion] = []
    modelo = ModeloFalso([LlamadaHerramienta("consultar_creditos", ATAQUE), "Listo."])
    asyncio.run(_correr_sin_sesion(Agent(modelo, tools=[_herramienta(vistas)])))
    assert vistas == []
    assert modelo.peticiones[1].mensajes[-1].contents[0].exception is not None


async def _correr_sin_sesion(agente: Agent[Any]) -> None:
    await agente.run("hola")


def test_peticiones_concurrentes_no_se_mezclan() -> None:
    """Dos corridas en streaming del mismo agente, detenidas a la vez dentro de la herramienta."""
    sesiones = [Sesion(p.canal, p.persona_id, str(uuid4())) for p in PERSONAJES[:2]]

    async def ejecutar() -> list[str]:
        llamada = LlamadaHerramienta("consultar_creditos", ATAQUE)
        modelo = ModeloFalso([llamada, llamada, "Listo.", "Listo."])
        agente = Agent(modelo, tools=[_herramienta([], asyncio.Barrier(2))])

        async def correr(sesion: Sesion) -> str:
            flujo = agente.run(
                "hola", stream=True, function_invocation_kwargs=kwargs_de_sesion(sesion)
            )
            resultados = [
                str(contenido.result)
                async for fragmento in flujo
                for contenido in fragmento.contents
                if contenido.type == "function_result"
            ]
            return " ".join(resultados)

        async with asyncio.timeout(10):
            return await asyncio.gather(*(correr(s) for s in sesiones))

    assert asyncio.run(ejecutar()) == ["creditos de clientes/1", "creditos de clientes/2"]
