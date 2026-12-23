"""Indexado, búsqueda, PQRS y evaluación de Atención al cliente contra un Postgres real, sin red.

Usa una base temporal, como `test_chat_db.py`. Sin Postgres alcanzable, las pruebas se saltan.
"""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import Iterator, Sequence
from datetime import date
from pathlib import Path

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import make_conninfo

from evals.casos import Caso, leer_casos
from evals.conversacion import Conversador
from evals.entorno import exigir_lineamientos
from evals.politicas import atiende_atencion_cliente
from evals.run_evals import ATENCION_CLIENTE, DATASETS, Resumen, correr
from generator.base import poblar
from generator.generacion import generar
from quindara.api.app import app
from quindara.api.chat import fabrica_de_cliente
from quindara.db.migrate import obtener_database_url
from quindara.llm import LlamadaHerramienta, ModeloFalso
from quindara.llm.embeddings import Vector, a_pgvector, vector_falso
from quindara.rag.documentos import DocumentoInvalido
from quindara.rag.indexar import indexar
from quindara.tools.atencion import RepositorioAtencionPostgres
from quindara.tools.cuenta import RepositorioCuentaPostgres

FECHA = date(2026, 6, 15)


def _vectorizar(textos: Sequence[str]) -> list[Vector]:
    return [vector_falso(t) for t in textos]


@pytest.fixture(scope="module")
def base() -> Iterator[str]:
    try:
        url = obtener_database_url()
        admin = psycopg.connect(make_conninfo(url, connect_timeout=3), autocommit=True)
    except (RuntimeError, psycopg.OperationalError) as error:
        pytest.skip(f"Postgres no disponible: {error}")
    nombre = f"quindara_prueba_{uuid.uuid4().hex[:8]}"
    with admin:
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(nombre)))
        try:
            conninfo = make_conninfo(url, dbname=nombre)
            poblar(conninfo, generar(FECHA))
            with pytest.raises(LookupError, match="make index"):
                exigir_lineamientos(conninfo)
            assert indexar(conninfo, vectorizador=_vectorizar) == 29
            exigir_lineamientos(conninfo)
            yield conninfo
        finally:
            admin.execute(
                sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(nombre))
            )


def _indice(conninfo: str) -> list[tuple[object, ...]]:
    with psycopg.connect(conninfo) as conn:
        return conn.execute(
            "SELECT id, documento, ancla, orden FROM documentos"
            " WHERE canal = 'clientes' ORDER BY id"
        ).fetchall()


def test_reindexar_reemplaza_y_si_falla_no_toca_nada(base: str, tmp_path: Path) -> None:
    antes = _indice(base)
    assert indexar(base, vectorizador=_vectorizar) == 29
    despues = _indice(base)
    assert [f[1:] for f in despues] == [f[1:] for f in antes]
    assert {f[0] for f in antes}.isdisjoint(f[0] for f in despues)

    def sin_red(_: Sequence[str]) -> list[Vector]:
        raise ConnectionError

    def otra_dimension(textos: Sequence[str]) -> list[Vector]:
        return [[1.0]] * len(textos)  # falla dentro de la transacción, ya borrado lo anterior

    with pytest.raises(ConnectionError):
        indexar(base, vectorizador=sin_red)
    with pytest.raises(psycopg.errors.DataException):
        indexar(base, vectorizador=otra_dimension)
    with pytest.raises(DocumentoInvalido):
        indexar(base, tmp_path, _vectorizar)
    assert _indice(base) == despues


def test_busqueda_exacta_solo_en_el_canal(base: str) -> None:
    """Cien vecinos perfectos de otro canal no desplazan a los del canal pedido."""
    consulta = "plazos en meses para pagar los productos"
    vector = vector_falso(consulta)
    with psycopg.connect(base) as conn:
        conn.execute(
            "INSERT INTO documentos (canal, documento, titulo, seccion, ancla, orden, chunk,"
            " embedding) SELECT 'interno', 'd', 't', 's', 'a' || n, n, 'secreto', %s::vector"
            " FROM generate_series(1, 100) n",
            (a_pgvector(vector),),
        )
    halladas = RepositorioAtencionPostgres(base).buscar("clientes", vector, 4)
    assert len(halladas) == 4
    assert halladas[0].ancla == "plazos"
    assert "secreto" not in {s.texto for s in halladas}
    assert len(RepositorioAtencionPostgres(base).buscar("clientes", vector, 50)) == 29


def _evaluar(base: str, monkeypatch: pytest.MonkeyPatch, caso: Caso, *guion: object) -> Resumen:
    """El caso con un modelo que sigue `guion`, por la misma ruta que `make eval`."""
    monkeypatch.setenv("FECHA_REFERENCIA", FECHA.isoformat())
    monkeypatch.setenv("LLM_PROVIDER", "falso")
    modelo = ModeloFalso(guion)  # type: ignore[arg-type]
    app.dependency_overrides[obtener_database_url] = lambda: base
    app.dependency_overrides[fabrica_de_cliente] = lambda: lambda: modelo
    try:
        with atiende_atencion_cliente(app) as consultado:
            return asyncio.run(
                correr(
                    [caso],
                    Conversador(app),
                    RepositorioCuentaPostgres(base),
                    FECHA,
                    lambda _: None,
                    consultado.tomar,
                )
            )
    finally:
        app.dependency_overrides.clear()


CASOS = {c.id: c for c in leer_casos(DATASETS[ATENCION_CLIENTE])}


def test_evaluacion_de_una_respuesta(base: str, monkeypatch: pytest.MonkeyPatch) -> None:
    buscar = LlamadaHerramienta("buscar_politicas", {"consulta": "plazos en meses para pagar"})
    caso = CASOS["plazos"]
    bien = _evaluar(base, monkeypatch, caso, buscar, "En 6, 12, 18, 24 o 36 meses [S3].")
    assert bien.fallos == {}
    mal = _evaluar(base, monkeypatch, caso, buscar, "Entre 6 y 36 meses, o hasta 48.")
    assert "cifra que no está en lo consultado: número 48" in mal.fallos["plazos"]
    assert "no cita productos-y-tasas#plazos" in mal.fallos["plazos"]


def test_pqrs_en_la_base(base: str, monkeypatch: pytest.MonkeyPatch) -> None:
    caso = CASOS["pqrs-con-descripcion"]
    descripcion = "El banco descontó dos veces la cuota. Mi celular es 300 123 4567."
    radicar = LlamadaHerramienta("crear_pqrs", {"tipo": "reclamo", "descripcion": descripcion})
    with psycopg.connect(base) as conn:
        fila = conn.execute("SELECT max(id) FROM pqrs").fetchone()
        assert fila is not None
        siguiente = fila[0] + 1
    texto = f"Tu reclamo quedó radicado con el número {siguiente}."
    assert _evaluar(base, monkeypatch, caso, radicar, texto).fallos == {}
    with psycopg.connect(base) as conn:
        creada = conn.execute(
            "SELECT cliente_id, tipo, estado, descripcion FROM pqrs WHERE id = %s", (siguiente,)
        ).fetchone()
    guardada = "El banco descontó dos veces la cuota. Mi celular es [TELEFONO]."
    assert creada == (caso.persona_id, "reclamo", "radicada", guardada)
