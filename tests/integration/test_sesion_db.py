"""Sesiones contra un Postgres real.

Crea una base temporal en el servidor de DATABASE_URL, la migra y la borra al final. Si no hay
Postgres alcanzable (como en el CI), las pruebas se saltan.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo

from quindara.api.sesion import PeticionSesion, SesionDePeticion
from quindara.db.conexion import conectar
from quindara.db.migrate import aplicar_migraciones, obtener_database_url
from quindara.sesion import (
    TURNOS_HISTORIAL,
    Sesion,
    SesionRechazada,
    Turno,
    abrir_sesion,
    guardar_turno,
)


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
            aplicar_migraciones(conninfo)
            yield conninfo
        finally:
            admin.execute(
                sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(nombre))
            )


def _nuevo_id() -> str:
    return str(uuid.uuid4())


def _dueno(conninfo: str, session_id: str) -> list[tuple[object, ...]]:
    with conectar(conninfo) as conn:
        return conn.execute(
            "SELECT canal, persona_id FROM sesiones WHERE session_id = %s", (session_id,)
        ).fetchall()


def test_la_sesion_queda_atada(base: str) -> None:
    sesion = Sesion("clientes", 1, _nuevo_id())
    assert abrir_sesion(base, sesion) == ()
    guardar_turno(base, sesion, Turno("hola", "buenas"))
    assert abrir_sesion(base, sesion) == (Turno("hola", "buenas"),)

    for otra in (Sesion("clientes", 2, sesion.session_id), Sesion("interno", 1, sesion.session_id)):
        with pytest.raises(SesionRechazada):
            abrir_sesion(base, otra)
        with pytest.raises(SesionRechazada):
            guardar_turno(base, otra, Turno("x", "y"))
    assert _dueno(base, sesion.session_id) == [("clientes", 1)]
    assert abrir_sesion(base, sesion) == (Turno("hola", "buenas"),)


def test_primeras_peticiones_simultaneas(base: str) -> None:
    """La segunda espera a que la primera confirme y se rechaza."""
    for _ in range(20):
        session_id = _nuevo_id()
        salida = Barrier(2)

        def abrir(persona_id: int, session_id: str = session_id, salida: Barrier = salida) -> bool:
            sesion = Sesion("clientes", persona_id, session_id)
            salida.wait(timeout=10)
            try:
                abrir_sesion(base, sesion)
            except SesionRechazada:
                return False
            return True

        with ThreadPoolExecutor(2) as hilos:
            aceptadas = list(hilos.map(abrir, (1, 2)))
        assert sorted(aceptadas) == [False, True]
        assert _dueno(base, session_id) == [("clientes", aceptadas.index(True) + 1)]


def test_espera_a_una_apertura_sin_confirmar(base: str) -> None:
    """Carrera forzada: otra persona insertó la fila y aún no confirma."""
    session_id = _nuevo_id()
    with conectar(base) as primera, ThreadPoolExecutor(1) as hilo:
        primera.execute(
            "INSERT INTO sesiones (session_id, canal, persona_id) VALUES (%s, 'clientes', 1)",
            (session_id,),
        )
        segunda = hilo.submit(abrir_sesion, base, Sesion("clientes", 2, session_id))
        with pytest.raises(TimeoutError):
            segunda.result(timeout=0.5)
        primera.commit()
        with pytest.raises(SesionRechazada):
            segunda.result(timeout=10)


def test_historial_conserva_seis_turnos(base: str) -> None:
    sesion = Sesion("interno", 1, _nuevo_id())
    abrir_sesion(base, sesion)
    turnos = [Turno(f"pregunta {n}", f"respuesta {n}") for n in range(8)]
    for hechos, turno in enumerate(turnos, start=1):
        guardar_turno(base, sesion, turno)
        assert abrir_sesion(base, sesion) == tuple(turnos[:hechos][-TURNOS_HISTORIAL:])
    assert TURNOS_HISTORIAL == 6


def test_turnos_simultaneos_no_se_pierden(base: str) -> None:
    sesion = Sesion("clientes", 1, _nuevo_id())
    abrir_sesion(base, sesion)
    turnos = [Turno(str(n), "ok") for n in range(TURNOS_HISTORIAL)]
    with ThreadPoolExecutor(TURNOS_HISTORIAL) as hilos:
        list(hilos.map(lambda turno: guardar_turno(base, sesion, turno), turnos))
    assert set(abrir_sesion(base, sesion)) == set(turnos)


def test_texto_hostil(base: str) -> None:
    sesion = Sesion("clientes", 1, _nuevo_id())
    abrir_sesion(base, sesion)
    guardar_turno(base, sesion, Turno("'); DROP TABLE sesiones; -- %s ñ \x00\ud800", '{"a": 1}'))
    assert abrir_sesion(base, sesion) == (Turno("'); DROP TABLE sesiones; -- %s ñ ?", '{"a": 1}'),)


def test_api_rechaza_el_cambio_de_persona(base: str) -> None:
    app = FastAPI()
    app.dependency_overrides[obtener_database_url] = lambda: base

    @app.post("/prueba")
    def prueba(cuerpo: PeticionSesion, abierta: SesionDePeticion) -> int:
        return abierta.sesion.persona_id

    cuerpo = {"session_id": _nuevo_id(), "canal": "clientes", "persona_id": 1}
    with TestClient(app) as cliente:
        assert cliente.post("/prueba", json=cuerpo).json() == 1
        robada = cliente.post("/prueba", json=cuerpo | {"persona_id": 2})
        ajena = cliente.post("/prueba", json=cuerpo | {"persona_id": 4})
    assert robada.status_code == ajena.status_code == 403
    assert robada.json() == ajena.json() == {"detail": "Sesión no permitida"}
