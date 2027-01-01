"""Códigos, topes y datos del día contra un Postgres real, con modelo falso."""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

import httpx2
import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo

from generator.base import mora_de_personajes, poblar
from generator.generacion import generar
from quindara import acceso
from quindara.acceso import (
    MENSAJES_POR_CODIGO,
    MENSAJES_POR_CONVERSACION,
    MENSAJES_POR_DIA,
    Restantes,
    SinAcceso,
    crear_codigo,
    gastar_mensaje,
    revisar_codigo,
)
from quindara.api.acceso import LimiteDeFallos, limite_de_fallos
from quindara.api.agentes import agente_estado_cuenta, agente_fijo
from quindara.api.app import app
from quindara.api.chat import fabrica_de_cliente
from quindara.datos_del_dia import renovar_si_cambio_el_dia
from quindara.db.conexion import conectar
from quindara.db.migrate import obtener_database_url
from quindara.llm import ModeloFalso

AYER = date(2026, 6, 14)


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
            poblar(conninfo, generar(AYER))
            yield conninfo
        finally:
            admin.execute(
                sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(nombre))
            )


@pytest.fixture(autouse=True)
def sin_uso(base: str) -> None:
    with conectar(base) as conn:
        conn.execute("TRUNCATE codigos_acceso, uso_conversaciones, uso_diario, sesiones")


def ejecutar(base: str, consulta: str, *valores: object) -> None:
    with conectar(base) as conn:
        conn.execute(consulta.encode(), valores)


def contar(base: str, tabla: str) -> int:
    with conectar(base) as conn:
        fila = conn.execute(
            sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(tabla))
        ).fetchone()
    assert fila is not None
    return int(fila[0])


def motivo(base: str, codigo: str, sesion: str = "s") -> str | None:
    try:
        gastar_mensaje(base, codigo, sesion)
    except SinAcceso as error:
        return error.motivo
    return None


def test_codigo(base: str) -> None:
    codigo, vence = crear_codigo(base, "Acme")
    with conectar(base) as conn:
        fila = conn.execute(
            "SELECT codigo, vence - creado_en, vence FROM codigos_acceso"
        ).fetchone()
    assert fila is not None
    assert codigo not in fila[0] and fila[1:] == (timedelta(days=30), vence)
    # Se acepta como lo escriba la persona; revisar no gasta.
    como_lo_escriba = f" {codigo.lower().replace('-', ' ')} "
    assert revisar_codigo(base, como_lo_escriba) == Restantes(40, 10)
    assert revisar_codigo(base, codigo) == Restantes(40, 10)
    assert motivo(base, "QND-2222-2222-2222") == "codigo_invalido"
    assert motivo(base, "") == "codigo_invalido"
    ejecutar(
        base,
        "UPDATE codigos_acceso SET creado_en = now() - interval '31 days', "
        "vence = now() - interval '1 day'",
    )
    assert motivo(base, codigo) == "codigo_vencido"


def test_topes(base: str) -> None:
    codigo, _ = crear_codigo(base, "Acme")
    otro, _ = crear_codigo(base, "Otra")
    assert gastar_mensaje(base, codigo, "s1") == Restantes(39, 9)
    for _ in range(MENSAJES_POR_CONVERSACION - 1):
        gastar_mensaje(base, codigo, "s1")
    assert motivo(base, codigo, "s1") == "tope_conversacion"
    assert motivo(base, otro, "s1") == "tope_conversacion"  # no se comparte la conversación
    assert revisar_codigo(base, codigo).codigo == 30  # un mensaje negado no se cuenta

    ejecutar(base, "UPDATE codigos_acceso SET mensajes_usados = %s", MENSAJES_POR_CODIGO - 1)
    assert gastar_mensaje(base, codigo, "s2") == Restantes(0, 9)
    assert motivo(base, codigo, "s3") == "tope_codigo"

    ejecutar(base, "UPDATE uso_diario SET mensajes = %s", MENSAJES_POR_DIA)
    assert motivo(base, otro, "s4") == "tope_diario"
    with pytest.raises(SinAcceso, match="tope_diario"):
        revisar_codigo(base, otro)
    assert contar(base, "uso_conversaciones") == 2  # el turno negado tampoco dejó conversación


def test_mensajes_simultaneos_no_pasan_el_tope(base: str) -> None:
    codigo, _ = crear_codigo(base, "Acme")
    ejecutar(base, "UPDATE codigos_acceso SET mensajes_usados = %s", MENSAJES_POR_CODIGO - 3)
    with ThreadPoolExecutor(8) as hilos:
        motivos = list(hilos.map(lambda i: motivo(base, codigo, f"s{i}"), range(8)))
    assert sorted(m or "" for m in motivos) == [""] * 3 + ["tope_codigo"] * 5


def test_chat_con_codigo(base: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LIVE_MODE", "on")
    limite = LimiteDeFallos()
    reemplazos = {
        obtener_database_url: lambda: base,
        limite_de_fallos: lambda: limite,
        agente_fijo: agente_estado_cuenta,
        fabrica_de_cliente: lambda: lambda: ModeloFalso(["Hola."]),
    }
    for original, reemplazo in reemplazos.items():
        monkeypatch.setitem(app.dependency_overrides, original, reemplazo)
    codigo, _ = crear_codigo(base, "Acme")
    cuerpo = {"session_id": str(uuid.uuid4()), "canal": "clientes", "persona_id": 1}
    with TestClient(app) as api:
        entrada = api.post("/acceso", json={"codigo_acceso": codigo})
        negada = api.post("/chat", json=cuerpo | {"mensaje": "hola"})
        assert contar(base, "sesiones") == 0  # sin permiso no se escribe nada
        origen = {"Origin": "https://quindara-agents.pages.dev"}
        mensaje = cuerpo | {"mensaje": "hola", "codigo_acceso": codigo}
        respuesta = api.post("/chat", json=mensaje, headers=origen)
    assert entrada.json() == {"restantes_codigo": 40, "restantes_conversacion": 10}
    assert "codigo_invalido" in negada.text
    assert '{"texto": "Hola."}' in respuesta.text
    assert respuesta.headers["X-Restantes-Codigo"] == "39"
    assert respuesta.headers["X-Restantes-Conversacion"] == "9"
    assert "X-Restantes-Codigo" in respuesta.headers["Access-Control-Expose-Headers"]
    assert respuesta.headers["Access-Control-Allow-Origin"] == origen["Origin"]


def test_ficha(base: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LIVE_MODE", "on")
    monkeypatch.setenv("FECHA_REFERENCIA", AYER.isoformat())
    limite = LimiteDeFallos()
    monkeypatch.setitem(app.dependency_overrides, obtener_database_url, lambda: base)
    monkeypatch.setitem(app.dependency_overrides, limite_de_fallos, lambda: limite)
    codigo, _ = crear_codigo(base, "Acme")
    with TestClient(app) as api:

        def pedir(persona: int, con: str | None = codigo) -> httpx2.Response:
            return api.post("/ficha", json={"persona_id": persona, "codigo_acceso": con})

        jorge = pedir(3)
        assert (jorge.status_code, pedir(1).json()["dias_mora"]) == (200, 0)
        assert (jorge.json()["dias_mora"], jorge.json()["fecha_datos"]) == (120, "2026-06-14")
        assert pedir(4).status_code == 404  # existe en la base, pero no es de la demo
        negada = pedir(3, None)
        assert (negada.status_code, negada.json()) == (403, {"motivo": "codigo_invalido"})
        monkeypatch.setenv("LIVE_MODE", "off")
        assert pedir(3).json() == {"motivo": "apagado"}
    assert revisar_codigo(base, codigo).codigo == MENSAJES_POR_CODIGO  # no gasta mensajes


def test_ficha_de_la_colaboradora(base: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LIVE_MODE", "on")
    monkeypatch.setenv("FECHA_REFERENCIA", AYER.isoformat())
    limite = LimiteDeFallos()
    monkeypatch.setitem(app.dependency_overrides, obtener_database_url, lambda: base)
    monkeypatch.setitem(app.dependency_overrides, limite_de_fallos, lambda: limite)
    codigo, _ = crear_codigo(base, "Acme")
    [cargo] = [e.cargo for e in generar(AYER).empleados if e.id == 1]
    with TestClient(app) as api:

        def pedir(persona: int, **canal: str) -> httpx2.Response:
            return api.post("/ficha", json={"persona_id": persona, "codigo_acceso": codigo} | canal)

        laura = pedir(1, canal="interno")
        assert (laura.status_code, laura.json()) == (
            200,
            {"fecha_datos": "2026-06-14", "cargo": cargo, "dias_disponibles": "12"},
        )
        mariana = pedir(1)  # sin canal, la de clientes
        assert mariana.json() == pedir(1, canal="clientes").json()
        assert (mariana.json()["dias_mora"], "cargo" in mariana.json()) == (0, False)
        assert pedir(2, canal="interno").status_code == 404  # empleado que no es de la demo
    assert revisar_codigo(base, codigo).codigo == MENSAJES_POR_CODIGO


def test_datos_del_dia(base: str, monkeypatch: pytest.MonkeyPatch) -> None:
    hoy = AYER + timedelta(days=1)
    monkeypatch.setenv("FECHA_REFERENCIA", hoy.isoformat())
    assert not renovar_si_cambio_el_dia(base)  # apagado: en local manda `make seed`
    assert mora_de_personajes(base, hoy)[3] == 121

    monkeypatch.setenv("DATOS_DEL_DIA", "on")
    codigo, _ = crear_codigo(base, "Acme")
    gastar_mensaje(base, codigo, "s1")
    ejecutar(
        base,
        "INSERT INTO sesiones (session_id, canal, persona_id) VALUES ('s1', 'clientes', 1)",
    )
    ejecutar(base, "INSERT INTO pqrs (cliente_id, tipo, descripcion) VALUES (1, 'queja', 'mía')")
    pqrs = contar(base, "pqrs")
    with ThreadPoolExecutor(4) as hilos:
        renovados = list(hilos.map(renovar_si_cambio_el_dia, [base] * 4))
    assert sorted(renovados) == [False, False, False, True]
    assert mora_de_personajes(base, hoy) == {1: 0, 2: 45, 3: 120}
    assert contar(base, "pqrs") == pqrs - 1
    assert contar(base, "sesiones") == 0
    assert revisar_codigo(base, codigo).codigo == 39  # el código y su uso se conservan
    assert not renovar_si_cambio_el_dia(base)


def test_crear_desde_la_terminal(
    base: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(acceso, "leer_entorno", lambda: {"DATABASE_URL_DEMO": base})
    assert acceso.main(["Acme"]) == 0
    codigo = capsys.readouterr().out.splitlines()[0]
    assert revisar_codigo(base, codigo).codigo == MENSAJES_POR_CODIGO
