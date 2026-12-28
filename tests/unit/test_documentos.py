"""Lector de los lineamientos y embeddings, sin red."""

from __future__ import annotations

import json
import re
from pathlib import Path

import httpx2
import pytest
from openai import OpenAI

from quindara.config import MODELO_EMBEDDING, RAIZ, ConfigLLM, cargar_config_llm
from quindara.guardrails import revisar_salida
from quindara.llm import embeddings
from quindara.llm.embeddings import (
    DIMENSIONES,
    RespuestaInvalida,
    vector_falso,
    vectorizar_compatible,
)
from quindara.rag.documentos import (
    DIRECTORIO_DOCUMENTOS,
    DocumentoInvalido,
    crear_ancla,
    leer_carpeta,
    leer_documento,
)

SECCIONES = leer_carpeta(DIRECTORIO_DOCUMENTOS / "clientes")
CONFIG = ConfigLLM("openai_compatible", "https://modelo.invalid/v1/", "modelo-x", "clave-x")


def test_documentos_reales() -> None:
    assert len(SECCIONES) == 29
    assert [s.orden for s in SECCIONES] == list(range(1, 30))
    assert len({(s.documento, s.ancla) for s in SECCIONES}) == 29
    primera = SECCIONES[0]
    assert (primera.documento, primera.ancla) == ("productos-y-tasas", "credito-de-consumo")
    assert primera.titulo == "Productos, montos, tasas y plazos"
    assert primera.para_vector.startswith(f"{primera.titulo}\nCrédito de consumo\n\nPara compras")


@pytest.mark.parametrize("seccion", SECCIONES, ids=lambda s: f"{s.documento}#{s.ancla}")
def test_el_guardrail_deja_pasar_los_lineamientos(seccion: object) -> None:
    texto = getattr(seccion, "texto", "")
    assert texto
    assert revisar_salida(texto).permitido


def test_reglamento_interno() -> None:
    """Va aparte de los lineamientos: otra carpeta, otro canal y ningún documento en común."""
    internas = leer_carpeta(DIRECTORIO_DOCUMENTOS / "interno")
    assert len(internas) == 18
    assert {s.documento for s in internas}.isdisjoint(s.documento for s in SECCIONES)


def test_la_pagina_solo_incluye_los_lineamientos_de_clientes() -> None:
    fuentes = [r for r in (RAIZ / "web" / "src").rglob("*.ts*") if ".test." not in r.name]
    citadas = [
        carpeta
        for ruta in fuentes
        for carpeta in re.findall(r"data/docs/?([^\s'\"`]*)", ruta.read_text(encoding="utf-8"))
    ]
    assert citadas == ["clientes/*.md"]


def test_ancla() -> None:
    assert crear_ancla("¿Más de 90 días?  Sí, año") == "mas-de-90-dias-si-ano"


@pytest.mark.parametrize(
    ("nombre", "contenido", "motivo"),
    [
        ("pagos.md", "# T\n\n## A\n\nx\n", "el nombre debe ser"),
        ("01-pagos.md", "## A\n\nx\n", "un solo título"),
        ("01-pagos.md", "# T\n\nsuelto\n\n## A\n\nx\n", "un solo título"),
        ("01-pagos.md", "# T\n", "no tiene secciones"),
        ("01-pagos.md", "# T\n\n## A\n\n## B\n\nx\n", "«A» está vacía"),
        ("01-pagos.md", "# T\n\n## ¿?\n\nx\n", "sin título"),
        ("01-pagos.md", "# T\n\n## Mora\n\nx\n\n## ¿Mora?\n\ny\n", "«mora» está repetida"),
        ("01-pagos.md", "# T\n\n## A\n\nx\n\n### B\n\ny\n", "tiene otro título"),
    ],
)
def test_documento_invalido(tmp_path: Path, nombre: str, contenido: str, motivo: str) -> None:
    ruta = tmp_path / nombre
    ruta.write_text(contenido, encoding="utf-8")
    with pytest.raises(DocumentoInvalido, match=motivo) as error:
        leer_documento(ruta)
    assert nombre in str(error.value)


def test_carpeta_invalida(tmp_path: Path) -> None:
    with pytest.raises(DocumentoInvalido, match="no hay documentos"):
        leer_carpeta(tmp_path)
    for nombre in ("01-pagos.md", "02-pagos.md"):
        (tmp_path / nombre).write_text("# T\n\n## A\n\nx\n", encoding="utf-8")
    with pytest.raises(DocumentoInvalido, match="ya hay otro documento"):
        leer_carpeta(tmp_path)


# --- Embeddings ---


def _simular(monkeypatch: pytest.MonkeyPatch, datos: list[dict[str, object]]) -> list[object]:
    """Servidor simulado; devuelve la lista donde quedan los cuerpos recibidos."""
    recibidos: list[object] = []

    def responder(peticion: httpx2.Request) -> httpx2.Response:
        recibidos.append(json.loads(peticion.content))
        return httpx2.Response(200, json={"object": "list", "model": "x", "data": datos})

    def cliente(**opciones: object) -> OpenAI:
        transporte = httpx2.MockTransport(responder)
        return OpenAI(**opciones, http_client=httpx2.Client(transport=transporte))  # type: ignore[arg-type]

    monkeypatch.setattr(embeddings, "OpenAI", cliente)
    return recibidos


def _fila(valor: float, tamano: int = DIMENSIONES, **extra: object) -> dict[str, object]:
    return {"object": "embedding", "embedding": [valor] * tamano} | extra


def test_peticion_y_orden(monkeypatch: pytest.MonkeyPatch) -> None:
    # Como Gemini: desordenados puede ser, y el de la posición 0 llega sin `index`.
    recibidos = _simular(monkeypatch, [_fila(2.0, index=1), _fila(1.0)])
    vectores = vectorizar_compatible(CONFIG, ["a", "b"])
    assert [v[0] for v in vectores] == [1.0, 2.0]
    assert recibidos == [
        {
            "model": "gemini-embedding-001",
            "input": ["a", "b"],
            "dimensions": 1536,
            "encoding_format": "float",
        }
    ]


@pytest.mark.parametrize(
    "datos",
    [
        [_fila(1.0)],
        [_fila(1.0), _fila(2.0)],
        [_fila(1.0), _fila(2.0, index=1), _fila(3.0, index=1)],
        [_fila(1.0), _fila(2.0, 768, index=1)],
    ],
    ids=["faltan", "sin_posicion", "sobran", "otra_dimension"],
)
def test_respuesta_invalida(
    monkeypatch: pytest.MonkeyPatch, datos: list[dict[str, object]]
) -> None:
    _simular(monkeypatch, datos)
    with pytest.raises(RespuestaInvalida):
        vectorizar_compatible(CONFIG, ["a", "b"])


def test_modelo_de_embeddings_opcional() -> None:
    base = {"LLM_PROVIDER": "falso"}
    assert cargar_config_llm(base).modelo_embedding == MODELO_EMBEDDING
    otro = cargar_config_llm(base | {"LLM_EMBEDDING_MODEL": "otro"})
    assert otro.modelo_embedding == "otro"


def test_vector_falso() -> None:
    def parecido(a: str, b: str) -> float:
        return sum(x * y for x, y in zip(vector_falso(a), vector_falso(b), strict=True))

    assert vector_falso("Cuotas en mora") == vector_falso("Cuotas en mora")
    assert parecido("pagar la cuota", "Las CUOTAS se pagan") > parecido("pagar la cuota", "RUT")
    assert any(vector_falso(""))  # con el vector cero, la distancia coseno no existe
