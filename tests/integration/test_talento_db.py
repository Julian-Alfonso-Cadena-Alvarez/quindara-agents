"""Talento Humano contra un Postgres real, sin red: solicitudes, nómina y reglamento por canal.

Usa una base temporal, como `test_chat_db.py`. Sin Postgres alcanzable, las pruebas se saltan.
"""

from __future__ import annotations

import json
import uuid
from collections.abc import Callable, Iterator, Sequence
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from functools import partial
from threading import Barrier
from time import monotonic, sleep

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo

from evals.casos import leer_casos
from evals.conversacion import Conversador
from evals.run_evals import DATASETS, TALENTO_HUMANO, _correr_agente
from generator.base import TABLAS_DE_DATOS, poblar
from generator.generacion import DatosSinteticos, generar
from quindara.acceso import MENSAJES_POR_CODIGO, crear_codigo, revisar_codigo
from quindara.agents.talento_humano.reglas import SolicitudNoValida, validar_solicitud
from quindara.api import acceso as api_acceso
from quindara.api.app import app
from quindara.api.chat import fabrica_de_cliente
from quindara.db.migrate import obtener_database_url
from quindara.llm import LlamadaHerramienta, ModeloFalso
from quindara.llm.embeddings import Vector, vector_falso
from quindara.rag import indexar as modulo_indexar
from quindara.rag.documentos import DIRECTORIO_DOCUMENTOS, leer_carpeta
from quindara.sesion import Sesion
from quindara.tools import talento as modulo_talento
from quindara.tools.atencion import RepositorioAtencionPostgres
from quindara.tools.talento import Colaborador, RepositorioTalentoPostgres, Vacaciones

FECHA = date(2026, 6, 15)
LAURA, OTRA = 1, 2
LUNES, VIERNES = date(2026, 7, 6), date(2026, 7, 10)
# Dos visitantes que conversan a la vez como Laura.
A, B = (Sesion("interno", LAURA, str(uuid.uuid4())) for _ in range(2))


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
        conn.execute("TRUNCATE solicitudes_vacaciones, sesiones")
    return RepositorioTalentoPostgres(base)


def _pedir(
    repositorio: RepositorioTalentoPostgres,
    desde: date,
    hasta: date,
    dias: int,
    sesion: Sesion = A,
) -> int:
    validar = partial(validar_solicitud, desde=desde, hasta=hasta, dias=dias)
    return repositorio.crear_solicitud(sesion, desde, hasta, dias, validar)


def _filas(repositorio: RepositorioTalentoPostgres) -> list[tuple[object, ...]]:
    with psycopg.connect(repositorio.conninfo) as conn:
        return conn.execute(
            "SELECT empleado_id, session_id, estado, aprobada_por FROM solicitudes_vacaciones"
        ).fetchall()


def _insertar_sin_conversacion(repositorio: RepositorioTalentoPostgres) -> int:
    with psycopg.connect(repositorio.conninfo) as conn:
        fila = conn.execute(
            "INSERT INTO solicitudes_vacaciones (empleado_id, desde, hasta, dias) "
            "VALUES (%s, %s, %s, 5) RETURNING id",
            (LAURA, LUNES, VIERNES),
        ).fetchone()
    assert fila is not None
    return int(fila[0])


def test_solicitud_pendiente_y_solo_de_su_conversacion(
    repositorio: RepositorioTalentoPostgres,
) -> None:
    assert repositorio.vacaciones(A) == Vacaciones(Decimal(12), ())
    numero = _pedir(repositorio, LUNES, VIERNES, 5)
    [solicitud] = repositorio.vacaciones(A).solicitudes
    assert (solicitud.id, solicitud.desde, solicitud.hasta, solicitud.dias) == (
        numero,
        LUNES,
        VIERNES,
        Decimal(5),
    )
    assert (solicitud.estado, solicitud.nombre_estado) == ("pendiente", "Pendiente de aprobación")
    assert repositorio.vacaciones(B).solicitudes == ()
    assert _filas(repositorio) == [(LAURA, A.session_id, "pendiente", None)]
    assert repositorio.solicitud(A, numero) == (solicitud, repositorio.vacaciones(A))


def test_cada_conversacion_empieza_con_su_saldo(repositorio: RepositorioTalentoPostgres) -> None:
    numero = _pedir(repositorio, LUNES, VIERNES, 5)
    decidida = repositorio.decidir(A, numero, "aprobada", "Jefe")
    assert decidida is not None
    solicitud, vacaciones = decidida
    assert (solicitud.id, solicitud.estado, solicitud.nombre_estado) == (
        numero,
        "aprobada",
        "Aprobada",
    )
    assert vacaciones == repositorio.vacaciones(A)
    assert (vacaciones.dias_disponibles, vacaciones.dias_aprobados) == (Decimal(7), Decimal(5))
    assert repositorio.vacaciones(B) == Vacaciones(Decimal(12), (), Decimal(0))
    assert repositorio.colaborador(LAURA).dias_disponibles == 12
    assert _filas(repositorio) == [(LAURA, A.session_id, "aprobada", "Jefe")]
    with psycopg.connect(repositorio.conninfo) as conn:
        fila = conn.execute(
            "SELECT dias_disponibles FROM vacaciones WHERE empleado_id = %s", (LAURA,)
        ).fetchone()
    assert fila == (Decimal(12),)


def test_pendiente_no_descuenta_pero_limita(repositorio: RepositorioTalentoPostgres) -> None:
    _pedir(repositorio, LUNES, VIERNES, 5)
    vacaciones = repositorio.vacaciones(A)
    assert (vacaciones.dias_disponibles, vacaciones.dias_aprobados) == (Decimal(12), Decimal(0))
    with pytest.raises(SolicitudNoValida, match="hasta 7"):
        _pedir(repositorio, date(2026, 8, 10), date(2026, 8, 20), 8)


def test_rechazar_no_descuenta(repositorio: RepositorioTalentoPostgres) -> None:
    numero = _pedir(repositorio, LUNES, VIERNES, 5)
    decidida = repositorio.decidir(A, numero, "rechazada", "Jefe")
    assert decidida is not None
    solicitud, vacaciones = decidida
    assert solicitud.estado == "rechazada"
    assert (vacaciones.dias_disponibles, vacaciones.dias_aprobados) == (Decimal(12), Decimal(0))
    assert repositorio.decidir(A, numero, "aprobada", "Jefe") is None  # no se cambia
    assert _filas(repositorio) == [(LAURA, A.session_id, "rechazada", "Jefe")]
    _pedir(repositorio, LUNES, VIERNES, 5)  # las fechas quedaron libres
    assert len(repositorio.vacaciones(A).solicitudes) == 2


def test_una_solicitud_ajena_no_se_ve_ni_se_decide(
    repositorio: RepositorioTalentoPostgres,
) -> None:
    de_a = _pedir(repositorio, LUNES, VIERNES, 5)
    de_ninguna = _insertar_sin_conversacion(repositorio)
    for sesion, numero in ((B, de_a), (B, de_ninguna), (A, de_ninguna), (A, 999_999)):
        with pytest.raises(LookupError):
            repositorio.solicitud(sesion, numero)
        with pytest.raises(LookupError):
            repositorio.decidir(sesion, numero, "aprobada", "Jefe")
    assert [fila[2:] for fila in _filas(repositorio)] == [("pendiente", None)] * 2


def test_las_de_ninguna_conversacion_se_ven_en_todas(
    repositorio: RepositorioTalentoPostgres,
) -> None:
    numero = _insertar_sin_conversacion(repositorio)
    for sesion in (A, B):
        assert [s.id for s in repositorio.vacaciones(sesion).solicitudes] == [numero]


def test_dos_decisiones_a_la_vez(repositorio: RepositorioTalentoPostgres) -> None:
    numero = _pedir(repositorio, LUNES, VIERNES, 5)
    listas = Barrier(2)

    def decidir() -> bool:
        listas.wait()
        return repositorio.decidir(A, numero, "aprobada", "Jefe") is not None

    with ThreadPoolExecutor(2) as hilos:
        intentos = [hilos.submit(decidir) for _ in range(2)]
        assert sorted(i.result() for i in intentos) == [False, True]
    assert repositorio.vacaciones(A).dias_disponibles == 7


def test_si_no_vale_no_se_guarda(repositorio: RepositorioTalentoPostgres) -> None:
    with pytest.raises(SolicitudNoValida, match="hasta 12"):
        _pedir(repositorio, LUNES, date(2026, 7, 23), 13)
    assert repositorio.vacaciones(A).solicitudes == ()


def test_si_la_solicitud_comprobada_no_aparece(
    repositorio: RepositorioTalentoPostgres, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Los candados lo impiden; si aun así pasara, es como si no existiera."""
    monkeypatch.setattr(modulo_talento, "_exigir_pedida", lambda *_: None)
    with pytest.raises(LookupError):
        repositorio.solicitud(A, 999_999)


def test_quien_no_existe(repositorio: RepositorioTalentoPostgres) -> None:
    with pytest.raises(LookupError):
        repositorio.colaborador(999_999)


def test_la_ficha_trae_cargo_y_saldo_de_la_base(
    repositorio: RepositorioTalentoPostgres, datos: DatosSinteticos
) -> None:
    [cargo] = [e.cargo for e in datos.empleados if e.id == LAURA]
    assert repositorio.colaborador(LAURA) == Colaborador(cargo, Decimal(12))


@pytest.mark.parametrize("misma", [True, False])
def test_dos_a_la_vez_no_gastan_los_mismos_dias(
    repositorio: RepositorioTalentoPostgres, misma: bool
) -> None:
    """Se piden 7 de los 12 días en fechas distintas. En una conversación solo cabe una; en dos,
    caben las dos."""
    listas = Barrier(2)

    def pedir(sesion: Sesion, desde: date, hasta: date) -> bool:
        listas.wait()
        try:
            _pedir(repositorio, desde, hasta, 7, sesion)
        except SolicitudNoValida:
            return False
        return True

    with ThreadPoolExecutor(2) as hilos:
        intentos = [
            hilos.submit(pedir, A, date(2026, 8, 10), date(2026, 8, 19)),
            hilos.submit(pedir, A if misma else B, date(2026, 9, 7), date(2026, 9, 15)),
        ]
        assert sorted(i.result() for i in intentos) == [not misma, True]
    assert len(_filas(repositorio)) == (1 if misma else 2)


def _esperar_bloqueo(conn: psycopg.Connection[tuple[object, ...]], intento: Future[object]) -> None:
    """Hasta que `intento` espere un candado en esta base."""
    limite = monotonic() + 10
    while not intento.done() and monotonic() < limite:
        fila = conn.execute(
            "SELECT count(*) FROM pg_locks l JOIN pg_database d ON d.oid = l.database "
            "WHERE d.datname = current_database() AND NOT l.granted"
        ).fetchone()
        if fila != (0,):
            return
        sleep(0.02)
    pytest.fail("No esperó ningún candado")


@pytest.mark.parametrize(
    ("operacion", "espera_en"),
    [
        (lambda r, _: _pedir(r, date(2026, 8, 10), date(2026, 8, 14), 5), "empleados"),
        (lambda r, numero: r.decidir(A, numero, "aprobada", "Jefe"), "empleados"),
        (lambda r, numero: r.solicitud(A, numero), "vacaciones"),
        (lambda r, _: r.vacaciones(A), "vacaciones"),
    ],
    ids=["crear_solicitud", "decidir", "solicitud", "vacaciones"],
)
def test_no_se_cruza_con_la_renovacion_diaria(
    repositorio: RepositorioTalentoPostgres,
    operacion: Callable[[RepositorioTalentoPostgres, int], object],
    espera_en: str,
) -> None:
    """La renovación bloquea las tablas en el orden de `TABLAS_DE_DATOS`. Quien la espera en una no
    puede tener ya ninguna de las siguientes: sería un bloqueo mutuo."""
    numero = _pedir(repositorio, LUNES, VIERNES, 5)
    corte = TABLAS_DE_DATOS.index(espera_en) + 1
    bloquear = sql.SQL("LOCK TABLE {} IN ACCESS EXCLUSIVE MODE")
    primeras, siguientes = (
        bloquear.format(sql.SQL(", ").join(map(sql.Identifier, tablas)))
        for tablas in (TABLAS_DE_DATOS[:corte], TABLAS_DE_DATOS[corte:])
    )
    with ThreadPoolExecutor(1) as hilo:
        with psycopg.connect(repositorio.conninfo) as renovacion:
            renovacion.execute(primeras)
            intento = hilo.submit(operacion, repositorio, numero)
            _esperar_bloqueo(renovacion, intento)
            renovacion.execute(siguientes + sql.SQL(" NOWAIT"))
        assert intento.result(timeout=10) is not None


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
        "session_id": A.session_id,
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
    [solicitud] = repositorio.vacaciones(A).solicitudes
    assert (solicitud.desde, solicitud.hasta) == (LUNES, VIERNES)
    assert (solicitud.dias, solicitud.estado) == (Decimal(5), "pendiente")
    assert '"opciones": ["talento_humano"]' in flujo
    assert '"resultado_resumido": "12 días disponibles"' in flujo
    assert (
        "event: pendiente_aprobacion\n"
        f'data: {{"tipo": "vacaciones", "id": {solicitud.id}}}\n\n'
        'event: respuesta\ndata: {"texto": "Listo."}\n\n'
    ) in flujo


def test_chat_y_aprobacion(
    repositorio: RepositorioTalentoPostgres, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Se pide por el chat, se aprueba por la ruta y el turno siguiente ya ve el saldo."""
    monkeypatch.setenv("FECHA_REFERENCIA", FECHA.isoformat())
    decision = json.dumps({"motivo": "Vacaciones.", "agente": "talento_humano"})
    fechas = {"desde": LUNES.isoformat(), "hasta": VIERNES.isoformat()}
    pedir = LlamadaHerramienta("solicitar_vacaciones", fechas)
    _chat(repositorio.conninfo, ModeloFalso([decision, pedir, "Listo."]))
    [solicitud] = repositorio.vacaciones(A).solicitudes

    app.dependency_overrides[obtener_database_url] = lambda: repositorio.conninfo
    try:
        with TestClient(app) as api:
            respuesta = api.post(
                f"/vacaciones/{solicitud.id}/aprobar",
                json={"decision": "aprobar"},
                headers={"X-Session-Id": A.session_id},
            )
    finally:
        app.dependency_overrides.clear()
    assert respuesta.status_code == 200
    assert respuesta.json()["saldo"]["disponibles"] == "7"

    consulta = LlamadaHerramienta("saldo_vacaciones")
    modelo = ModeloFalso([decision, consulta, "Te quedan 7."])
    flujo = _chat(repositorio.conninfo, modelo, mensaje="¿Cuántos días me quedan?")
    assert '"resultado_resumido": "7 días disponibles"' in flujo


def test_evaluacion_con_la_solicitud_aprobada(
    repositorio: RepositorioTalentoPostgres, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Por la misma ruta que `make eval`: lo que puede decir cambia cuando se aprueba."""
    monkeypatch.setenv("FECHA_REFERENCIA", FECHA.isoformat())
    [caso] = [c for c in leer_casos(DATASETS[TALENTO_HUMANO]) if c.id == "th-aprobada"]
    fechas = {"desde": "2027-03-01", "hasta": "2027-03-05"}
    pedir = LlamadaHerramienta("solicitar_vacaciones", fechas)
    consulta = LlamadaHerramienta("saldo_vacaciones")

    def evaluar(final: str) -> dict[str, str]:
        modelos = iter([ModeloFalso([pedir, "Quedó pendiente."]), ModeloFalso([consulta, final])])
        app.dependency_overrides[obtener_database_url] = lambda: repositorio.conninfo
        app.dependency_overrides[fabrica_de_cliente] = lambda: lambda: next(modelos)
        try:
            return _correr_agente(
                TALENTO_HUMANO, [caso], Conversador(app), repositorio.conninfo, FECHA
            ).fallos
        finally:
            app.dependency_overrides.clear()

    assert evaluar("Te quedan 7 días.") == {}
    assert "12 días" in evaluar("Te quedan 12 días, no 7.")["th-aprobada"]


def test_el_chat_publico_abre_el_canal_interno_con_codigo(
    repositorio: RepositorioTalentoPostgres, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("LIVE_MODE", "on")
    monkeypatch.setenv("FECHA_REFERENCIA", FECHA.isoformat())
    monkeypatch.setattr(api_acceso, "_limite", api_acceso.LimiteDeFallos())
    codigo, _ = crear_codigo(repositorio.conninfo, "Prueba")

    modelo = ModeloFalso([])
    flujo = _chat(repositorio.conninfo, modelo)
    assert flujo == 'event: sin_cupo\ndata: {"motivo": "codigo_invalido"}\n\n'
    assert modelo.peticiones == []

    decision = json.dumps({"motivo": "Vacaciones.", "agente": "talento_humano"})
    flujo = _chat(repositorio.conninfo, ModeloFalso([decision, "Hola."]), codigo_acceso=codigo)
    assert '"agente": "talento_humano"' in flujo
    assert '{"texto": "Hola."}' in flujo
    restantes = revisar_codigo(repositorio.conninfo, codigo)
    assert restantes.codigo == MENSAJES_POR_CODIGO - 1
