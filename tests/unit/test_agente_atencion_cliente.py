"""Atención al cliente: herramientas, citas y `/chat`, con modelo falso y sin base."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable, Iterator, Sequence
from functools import partial
from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from quindara.agents.atencion_cliente.agent import NOMBRE, PROMPT, crear_agente
from quindara.agents.atencion_cliente.citas import leer_citas
from quindara.agents.atencion_cliente.tools import ResultadoPoliticas, SeccionConsultada
from quindara.agents.comun import AgenteChat
from quindara.api import chat as modulo_chat
from quindara.api.agentes import agente_fijo
from quindara.api.app import app
from quindara.api.chat import FALLO
from quindara.guardrails import MENSAJES, Regla, revisar_salida
from quindara.llm import LlamadaHerramienta, ModeloFalso
from quindara.llm.embeddings import Vector, vector_falso
from quindara.rag.documentos import DIRECTORIO_DOCUMENTOS, leer_carpeta
from quindara.sesion import Sesion, Turno, kwargs_de_sesion
from quindara.tools.atencion import SeccionHallada, TipoPqrs
from tests.unit.test_chat import cuerpo, leer_sse

SECCIONES = leer_carpeta(DIRECTORIO_DOCUMENTOS / "clientes")


class RepositorioFalso:
    """Búsqueda en memoria sobre los documentos reales y PQRS en una lista."""

    def __init__(self) -> None:
        self.pqrs: list[tuple[int, str, str]] = []
        self.canales: list[str] = []

    def buscar(self, canal: str, vector: Vector, limite: int) -> tuple[SeccionHallada, ...]:
        self.canales.append(canal)

        def parecido(texto: str) -> float:
            otro = vector_falso(texto)
            norma = sum(x * x for x in otro) ** 0.5
            return float(sum(x * y for x, y in zip(vector, otro, strict=True)) / norma)

        orden = sorted(SECCIONES, key=lambda s: -parecido(s.para_vector))
        return tuple(
            SeccionHallada(s.documento, s.titulo, s.seccion, s.ancla, s.orden, s.texto)
            for s in orden[:limite]
        )

    def crear_pqrs(self, cliente_id: int, tipo: TipoPqrs, descripcion: str) -> int:
        self.pqrs.append((cliente_id, tipo, descripcion))
        return 70 + len(self.pqrs)


def _vectorizar(textos: Sequence[str]) -> list[Vector]:
    return [vector_falso(t) for t in textos]


type Preguntar = Callable[..., list[Any]]


@pytest.fixture
def repositorio_falso() -> RepositorioFalso:
    return RepositorioFalso()


@pytest.fixture
def guardados(monkeypatch: pytest.MonkeyPatch) -> list[Turno]:
    turnos: list[Turno] = []
    monkeypatch.setattr(modulo_chat, "guardar_turno", lambda _, __, t: turnos.append(t))
    return turnos


@pytest.fixture
def preguntar(
    modelos: Callable[..., None], guardados: list[Turno], repositorio_falso: RepositorioFalso
) -> Iterator[Preguntar]:
    """`preguntar(paso, …)`: eventos de un turno en el que el modelo sigue ese guion."""
    crear = partial(crear_agente, repositorio=repositorio_falso, vectorizador=_vectorizar)
    agente = AgenteChat(NOMBRE, "", PROMPT, crear, leer_citas)
    app.dependency_overrides[agente_fijo] = lambda: agente

    with TestClient(app) as api:

        def _preguntar(*guion: Any, **cambios: object) -> list[Any]:
            modelos(ModeloFalso(guion))
            return leer_sse(api.post("/chat", json=cuerpo("hola", **cambios)).text)

        yield _preguntar


BUSCAR = LlamadaHerramienta("buscar_politicas", {"consulta": "plazos en meses para pagar"})
CASO = "Me cobraron dos veces la cuota de este mes."


def _radicar(descripcion: str = CASO, tipo: str = "reclamo") -> LlamadaHerramienta:
    return LlamadaHerramienta("crear_pqrs", {"tipo": tipo, "descripcion": descripcion})


# --- Citas ---


def test_respuesta_con_fuentes(
    preguntar: Preguntar, guardados: list[Turno], repositorio_falso: RepositorioFalso
) -> None:
    eventos = preguntar(BUSCAR, "Puedes pagar en 6 o 36 meses [S3]. Tú eliges el plazo [S3].")
    texto = "Puedes pagar en 6 o 36 meses. Tú eliges el plazo."
    fuente = {
        "documento": "productos-y-tasas",
        "titulo": "Productos, montos, tasas y plazos",
        "seccion": "Plazos",
        "ancla": "plazos",
    }
    assert eventos == [
        ("agente_activo", {"agente": "atencion_cliente"}),
        (
            "herramienta",
            {
                "agente": "atencion_cliente",
                "nombre": "buscar_politicas",
                "argumentos_sin_pii": {"consulta": "plazos en meses para pagar"},
                "resultado_resumido": "4 secciones encontradas",
            },
        ),
        ("respuesta", {"texto": texto, "fuentes": [fuente]}),
    ]
    assert guardados == [Turno("hola", texto)]
    assert repositorio_falso.canales == ["clientes"]


def test_cita_inventada_se_descarta(preguntar: Preguntar, caplog: pytest.LogCaptureFixture) -> None:
    # S99 no existe; sin búsqueda en el turno, tampoco vale una que sí existe.
    datos = preguntar(BUSCAR, "Son 36 meses [S3][S99].")[-1][1]
    assert [f["ancla"] for f in datos["fuentes"]] == ["plazos"]
    assert datos["texto"] == "Son 36 meses."
    assert "citas_descartadas=[S99]" in caplog.text
    assert preguntar("Son 36 meses [S3].")[-1][1] == {"texto": "Son 36 meses."}


def test_solo_marcas_es_una_respuesta_vacia(preguntar: Preguntar) -> None:
    assert preguntar(BUSCAR, "[S3]")[-1][1] == {"texto": FALLO}


@pytest.mark.parametrize(
    ("escrito", "visible", "anclas"),
    [
        ("Sí [S1, S2].", "Sí.", ["a1", "a2"]),
        ("Sí [S2; 1].", "Sí.", ["a2", "a1"]),
        ("Sí (S1) y no [s2]", "Sí y no", ["a1", "a2"]),
        ("Sí [S1][S1]\nNo [ S2 ].", "Sí\nNo.", ["a1", "a2"]),
        ("Sí S1.", "Sí.", ["a1"]),
        ("Paga $ 800.000 [S1]", "Paga $ 800.000", ["a1"]),
        ("Son 12 meses (máximo 36).", "Son 12 meses (máximo 36).", []),
    ],
)
def test_formas_de_la_marca(escrito: str, visible: str, anclas: list[str]) -> None:
    resultado = ResultadoPoliticas(
        resumen="",
        secciones=[
            SeccionConsultada(
                marca=f"[S{n}]", documento="d", titulo="T", seccion="S", ancla=f"a{n}", texto="x"
            )
            for n in (1, 2)
        ],
    ).model_dump_json()
    texto, fuentes = leer_citas(escrito, ["No se ejecutó: tope", '{"radicado": 1}', resultado])
    assert (texto, [f.ancla for f in fuentes]) == (visible, anclas)


def test_el_guardrail_revisa_el_texto_visible(preguntar: Preguntar, guardados: list[Turno]) -> None:
    """Una marca en medio no esconde una promesa."""
    datos = preguntar(BUSCAR, "Te garantizo [S3] la aprobación del crédito [S14].")[-1][1]
    assert datos == {"texto": MENSAJES[Regla.PROMESA_CONDICIONES], "bloqueo": "salida"}
    assert guardados == []


def test_fuga_del_prompt_propio(preguntar: Preguntar) -> None:
    datos = preguntar(PROMPT.split("# Límites")[1])[-1][1]
    assert datos == {"texto": MENSAJES[Regla.FUGA_PROMPT], "bloqueo": "salida"}


@pytest.mark.parametrize(
    "texto",
    [
        "Ese dato lo ve Estado de cuenta.",
        "No puedo ver tu saldo, tus cuotas ni tu mora: eso lo ve Estado de cuenta.",
        "Atiendo preguntas sobre productos, tasas, plazos, requisitos, pagos, mora y acuerdos de "
        "pago, y puedo radicar peticiones, quejas, reclamos y sugerencias.",
        "No tengo esa información, pero te puede ayudar un asesor.",
        "Tu queja quedó radicada con el número 52.",
    ],
)
def test_respuestas_propias_del_agente_pasan(texto: str) -> None:
    """Las que el modelo arma con palabras del prompt no son una fuga."""
    assert revisar_salida(texto, PROMPT).permitido


# --- PQRS ---


@pytest.mark.parametrize("persona_id", [1, 3])
def test_pqrs_queda_a_nombre_de_la_sesion(
    preguntar: Preguntar, repositorio_falso: RepositorioFalso, persona_id: int
) -> None:
    llamada = LlamadaHerramienta(
        "crear_pqrs", {"tipo": "reclamo", "descripcion": CASO, "cliente_id": 2}
    )
    eventos = preguntar(llamada, "Quedó con el número 71.", persona_id=persona_id)
    assert eventos[1][1]["resultado_resumido"] == "PQRS radicada con el número 71"
    assert "fuentes" not in eventos[-1][1]
    assert repositorio_falso.pqrs == [(persona_id, "reclamo", CASO)]


def test_una_pqrs_por_turno(preguntar: Preguntar, repositorio_falso: RepositorioFalso) -> None:
    eventos = preguntar([_radicar(), _radicar()], _radicar(tipo="queja"), "Listo.")
    resumenes = [d["resultado_resumido"] for e, d in eventos if e == "herramienta"]
    assert sorted(resumenes) == ["No se radicó la PQRS"] * 2 + ["PQRS radicada con el número 71"]
    assert len(repositorio_falso.pqrs) == 1
    preguntar(_radicar(), "Listo.")  # el tope es del turno, no de la conversación
    assert len(repositorio_falso.pqrs) == 2


@pytest.mark.parametrize("descripcion", ["", "  una queja  ", "x" * 1001])
def test_pqrs_sin_descripcion_util(
    preguntar: Preguntar, repositorio_falso: RepositorioFalso, descripcion: str
) -> None:
    eventos = preguntar(_radicar(descripcion), "¿Qué pasó?")
    assert eventos[1][1]["resultado_resumido"] == "No se radicó la PQRS"
    assert repositorio_falso.pqrs == []


def test_tipo_inexistente(preguntar: Preguntar, repositorio_falso: RepositorioFalso) -> None:
    preguntar(_radicar(tipo="demanda"), "No pude.")
    assert repositorio_falso.pqrs == []


def test_datos_personales_de_la_pqrs(
    preguntar: Preguntar, repositorio_falso: RepositorioFalso, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    privados = ["1020304050", "3001234567", "ana@correo.co"]
    texto = f"{CASO} Mi cédula es {privados[0]}, mi celular {privados[1]} y mi correo {privados[2]}"
    eventos = preguntar(_radicar(texto), "Quedó radicada.")
    [(_, _, guardada)] = repositorio_falso.pqrs
    for visto in (guardada, str(eventos)):
        assert CASO in visto
        assert [p for p in privados if p in visto] == []
    registros = "\n".join(r.getMessage() for r in caplog.records if r.name.startswith("quindara"))
    assert "herramienta=crear_pqrs" in registros
    assert CASO not in registros


def test_canal_interno_no_usa_las_herramientas(repositorio_falso: RepositorioFalso) -> None:
    """En el canal interno, el id 1 es de una empleada."""
    sesion = Sesion("interno", 1, str(uuid4()))

    async def correr() -> None:
        modelo = ModeloFalso([[BUSCAR, _radicar()], "No pude."])
        agente = crear_agente(modelo, repositorio_falso, _vectorizar)
        await agente.run("hola", function_invocation_kwargs=kwargs_de_sesion(sesion))

    asyncio.run(correr())
    assert (repositorio_falso.canales, repositorio_falso.pqrs) == ([], [])
