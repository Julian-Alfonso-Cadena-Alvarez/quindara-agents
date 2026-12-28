"""Talento Humano contra un Postgres real, sin red: solicitudes, nómina y reglamento por canal.

Usa una base temporal, como `test_chat_db.py`. Sin Postgres alcanzable, las pruebas se saltan.
"""

from __future__ import annotations

import json
import uuid
from collections.abc import Iterator, Sequence
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from functools import partial
from threading import Barrier

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo

from generator.base import poblar
from generator.generacion import DatosSinteticos, generar
from quindara.acceso import crear_codigo
from quindara.agents.talento_humano.reglas import SolicitudNoValida, validar_solicitud
from quindara.api.app import app
from quindara.api.chat import SIN_AGENTE, fabrica_de_cliente
from quindara.db.migrate import obtener_database_url
from quindara.llm import LlamadaHerramienta, ModeloFalso
from quindara.llm.embeddings import Vector, vector_falso
from quindara.rag import indexar as modulo_indexar
from quindara.rag.documentos import DIRECTORIO_DOCUMENTOS, leer_carpeta
from quindara.tools.atencion import RepositorioAtencionPostgres
from quindara.tools.talento import RepositorioTalentoPostgres, Vacaciones

FECHA = date(2026, 6, 15)
LAURA, OTRA = 1, 2
LUNES, VIERNES = date(2026, 7, 6), date(2026, 7, 10)


def _vectorizar(textos: Sequence[str]) -> list[Vector]:
    return [vector_falso(t) for t in textos]


@pytest.fixture(scope="module")
def datos() -> DatosSinteticos:
    return generar(FECHA)


@pytest.fixture(scope="module")
def base(datos: DatosSinteticos) -> Iterator[str]:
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
            poblar(conninfo, datos)
            yield conninfo
        finally:
            admin.execute(
                sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(nombre))
            )


@pytest.fixture
def repositorio(base: str) -> RepositorioTalentoPostgres:
    with psycopg.connect(base) as conn:
        conn.execute("TRUNCATE solicitudes_vacaciones")
    return RepositorioTalentoPostgres(base)


def _pedir(repositorio: RepositorioTalentoPostgres, desde: date, hasta: date, dias: int) -> int:
    validar = partial(validar_solicitud, desde=desde, hasta=hasta, dias=dias)
    return repositorio.crear_solicitud(LAURA, desde, hasta, dias, validar)


def test_solicitud_pendiente_y_solo_de_su_duena(repositorio: RepositorioTalentoPostgres) -> None:
    assert repositorio.vacaciones(LAURA) == Vacaciones(Decimal(12), ())
    numero = _pedir(repositorio, LUNES, VIERNES, 5)
    vacaciones = repositorio.vacaciones(LAURA)
    assert vacaciones.dias_disponibles == 12  # no se descuentan mientras nadie apruebe
    [solicitud] = vacaciones.solicitudes
    assert (solicitud.id, solicitud.desde, solicitud.hasta, solicitud.dias) == (
        numero,
        LUNES,
        VIERNES,
        Decimal(5),
    )
    assert (solicitud.estado, solicitud.nombre_estado) == ("pendiente", "Pendiente de aprobación")
    assert repositorio.vacaciones(OTRA).solicitudes == ()
    with psycopg.connect(repositorio.conninfo) as conn:
        fila = conn.execute("SELECT empleado_id, aprobada_por FROM solicitudes_vacaciones")
        assert fila.fetchall() == [(LAURA, None)]


def test_si_no_vale_no_se_guarda(repositorio: RepositorioTalentoPostgres) -> None:
    with pytest.raises(SolicitudNoValida, match="hasta 12"):
        _pedir(repositorio, LUNES, date(2026, 7, 23), 13)
    assert repositorio.vacaciones(LAURA).solicitudes == ()
    with pytest.raises(LookupError):
        repositorio.crear_solicitud(999_999, LUNES, VIERNES, 5, lambda _: None)


def test_dos_a_la_vez_no_gastan_los_mismos_dias(repositorio: RepositorioTalentoPostgres) -> None:
    """Dos conversaciones piden 7 de los 12 días en fechas distintas: solo cabe una."""
    listas = Barrier(2)

    def pedir(desde: date, hasta: date) -> bool:
        listas.wait()
        try:
            _pedir(repositorio, desde, hasta, 7)
        except SolicitudNoValida:
            return False
        return True

    with ThreadPoolExecutor(2) as hilos:
        intentos = [
            hilos.submit(pedir, date(2026, 8, 10), date(2026, 8, 19)),
            hilos.submit(pedir, date(2026, 9, 7), date(2026, 9, 15)),
        ]
        assert sorted(i.result() for i in intentos) == [False, True]
    assert len(repositorio.vacaciones(LAURA).solicitudes) == 1


def test_nomina_propia(repositorio: RepositorioTalentoPostgres, datos: DatosSinteticos) -> None:
    propia = [n for n in datos.nomina if n.empleado_id == LAURA]
    leida = repositorio.nomina(LAURA)
    assert [(m.mes, m.devengado, m.deducciones) for m in leida] == [
        (n.mes, n.devengado, n.deducciones) for n in reversed(propia)
    ]
    assert leida != repositorio.nomina(OTRA)


def test_cada_canal_busca_solo_en_sus_documentos(
    base: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """`make index` guarda los dos canales. El reglamento no sale en el canal de clientes, aunque se
    busque con su propio texto, y los lineamientos no salen en el interno."""
    monkeypatch.setenv("DATABASE_URL", base)
    monkeypatch.setenv("LLM_PROVIDER", "falso")
    assert modulo_indexar.main() == 0
    assert "clientes 29, interno 18" in capsys.readouterr().out
    clientes = leer_carpeta(DIRECTORIO_DOCUMENTOS / "clientes")
    internas = leer_carpeta(DIRECTORIO_DOCUMENTOS / "interno")
    atencion, talento = RepositorioAtencionPostgres(base), RepositorioTalentoPostgres(base)
    for seccion in internas:
        [vector] = _vectorizar([seccion.para_vector])
        assert talento.buscar("interno", vector, 1)[0].texto == seccion.texto
        halladas = atencion.buscar("clientes", vector, 100)
        assert len(halladas) == len(clientes)
        assert {s.texto for s in halladas} == {s.texto for s in clientes}
    [vector] = _vectorizar([clientes[0].para_vector])
    assert {s.texto for s in talento.buscar("interno", vector, 100)} == {s.texto for s in internas}

    # Reindexar un canal no toca el otro.
    assert modulo_indexar.indexar(base, vectorizador=_vectorizar) == 29
    assert len(talento.buscar("interno", vector, 100)) == 18


def _chat(base: str, modelo: ModeloFalso, **cambios: object) -> str:
    app.dependency_overrides[obtener_database_url] = lambda: base
    app.dependency_overrides[fabrica_de_cliente] = lambda: lambda: modelo
    cuerpo = {
        "session_id": str(uuid.uuid4()),
        "canal": "interno",
        "persona_id": LAURA,
        "mensaje": "Quiero vacaciones del 6 al 10 de julio de 2026",
    }
    try:
        with TestClient(app) as api:
            return api.post("/chat", json=cuerpo | cambios).text
    finally:
        app.dependency_overrides.clear()


def test_chat_del_canal_interno(
    repositorio: RepositorioTalentoPostgres, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Con el orquestador, el agente y la base reales."""
    monkeypatch.setenv("FECHA_REFERENCIA", FECHA.isoformat())
    decision = json.dumps({"motivo": "Pide vacaciones.", "agente": "talento_humano"})
    fechas = {"desde": LUNES.isoformat(), "hasta": VIERNES.isoformat()}
    pedir = LlamadaHerramienta("solicitar_vacaciones", fechas)
    modelo = ModeloFalso([decision, LlamadaHerramienta("saldo_vacaciones"), pedir, "Listo."])
    flujo = _chat(repositorio.conninfo, modelo)
    [solicitud] = repositorio.vacaciones(LAURA).solicitudes
    assert (solicitud.desde, solicitud.hasta) == (LUNES, VIERNES)
    assert (solicitud.dias, solicitud.estado) == (Decimal(5), "pendiente")
    assert '"opciones": ["talento_humano"]' in flujo
    assert '"resultado_resumido": "12 días disponibles"' in flujo
    assert (
        "event: pendiente_aprobacion\n"
        f'data: {{"tipo": "vacaciones", "id": {solicitud.id}}}\n\n'
        'event: respuesta\ndata: {"texto": "Listo."}\n\n'
    ) in flujo


def test_el_chat_publico_no_abre_el_canal_interno(
    repositorio: RepositorioTalentoPostgres, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Ni con un código vigente."""
    monkeypatch.setenv("LIVE_MODE", "on")
    codigo, _ = crear_codigo(repositorio.conninfo, "Prueba")
    modelo = ModeloFalso([])
    flujo = _chat(repositorio.conninfo, modelo, codigo_acceso=codigo)
    assert SIN_AGENTE in flujo
    assert modelo.peticiones == []
