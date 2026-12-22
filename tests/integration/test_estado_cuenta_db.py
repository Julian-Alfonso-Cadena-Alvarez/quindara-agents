"""Estado de cuenta contra un Postgres real: el SQL de las herramientas y del certificado.

Crea una base temporal en el servidor de DATABASE_URL, la puebla y la borra al final. Si no hay
Postgres alcanzable (como en el CI), las pruebas se saltan.
"""

from __future__ import annotations

import asyncio
import json
import uuid
from collections.abc import Iterator
from datetime import date
from typing import Any

import psycopg
import pytest
from agent_framework import FunctionInvocationContext
from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo

from generator.base import poblar
from generator.generacion import generar
from quindara.agents.estado_cuenta.tools import crear_herramientas
from quindara.api.certificados import router
from quindara.db.conexion import conectar
from quindara.db.migrate import obtener_database_url
from quindara.sesion import Sesion, SesionRechazada, abrir_sesion, buscar_sesion, kwargs_de_sesion
from quindara.tools.cuenta import RepositorioCuentaPostgres

# Distinta de hoy: las herramientas deben usar la misma fecha que el generador.
FECHA = date(2026, 6, 15)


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
            yield conninfo
        finally:
            admin.execute(
                sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(nombre))
            )


@pytest.fixture(autouse=True)
def fecha_fija(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FECHA_REFERENCIA", FECHA.isoformat())


def _sesion(persona_id: int = 1, canal: str = "clientes") -> Sesion:
    return Sesion(canal, persona_id, str(uuid.uuid4()))


def _llamar(base: str, nombre: str, persona_id: int, **argumentos: Any) -> dict[str, Any]:
    herramientas = {h.name: h for h in crear_herramientas(RepositorioCuentaPostgres(base))}
    contexto = FunctionInvocationContext(
        function=herramientas[nombre],
        arguments=argumentos,
        kwargs=kwargs_de_sesion(_sesion(persona_id)),
    )
    contenidos = asyncio.run(herramientas[nombre].invoke(arguments=argumentos, context=contexto))
    resultado: dict[str, Any] = json.loads(contenidos[0].text or "")
    return resultado


# Cálculo independiente del de Python, con el estado guardado de cada cuota.
_ESPERADO = """
SELECT cr.id,
       cr.estado,
       coalesce(sum(cu.valor) FILTER (WHERE cu.estado <> 'pagada'), 0)::numeric(14,2)::text,
       coalesce(sum(cu.valor) FILTER (WHERE cu.estado = 'vencida'), 0)::numeric(14,2)::text,
       coalesce(%(fecha)s::date - min(cu.vence) FILTER (WHERE cu.estado = 'vencida'), 0),
       min(cu.vence) FILTER (WHERE cu.estado = 'pendiente')
FROM creditos cr
JOIN cuotas cu ON cu.credito_id = cr.id
WHERE cr.cliente_id = %(cliente)s
GROUP BY cr.id
ORDER BY cr.id
"""


@pytest.mark.parametrize(("persona_id", "mora"), [(1, 0), (2, 45), (3, 120)])
def test_cifras_iguales_al_sql(base: str, persona_id: int, mora: int) -> None:
    with conectar(base) as conn:
        esperado = conn.execute(_ESPERADO, {"fecha": FECHA, "cliente": persona_id}).fetchall()
    creditos = _llamar(base, "consultar_creditos", persona_id)["creditos"]
    pagos = _llamar(base, "proximo_pago", persona_id)["creditos"]
    obtenido = [
        (
            c["credito_id"],
            c["estado"],
            c["saldo"]["valor"],
            c["valor_vencido"]["valor"],
            c["dias_mora"],
            date.fromisoformat(p["proxima_cuota"]["vence"]),
        )
        for c, p in zip(creditos, pagos, strict=True)
    ]
    assert obtenido == esperado
    assert {c["dias_mora"] for c in creditos} == {mora}


def test_pagos_iguales_al_sql(base: str) -> None:
    resultado = _llamar(base, "consultar_pagos", 1)
    with conectar(base) as conn:
        fila = conn.execute(
            "SELECT count(*), sum(valor)::text FROM pagos WHERE credito_id IN (1, 2)"
        ).fetchone()
    assert fila == (len(resultado["pagos"]), resultado["total_pagado"]["valor"])
    assert {p["canal"] for p in resultado["pagos"]} <= {
        "PSE",
        "Efectivo en oficina",
        "Tarjeta",
        "Débito automático",
        "Corresponsal bancario",
    }


@pytest.mark.parametrize("nombre", ["consultar_creditos", "consultar_pagos", "proximo_pago"])
def test_credito_ajeno_igual_que_inexistente(base: str, nombre: str) -> None:
    ajeno = _llamar(base, nombre, 1, credito_id=3)
    assert ajeno == _llamar(base, nombre, 1, credito_id=10**30)
    assert ajeno["encontrado"] is False


def test_buscar_sesion_no_abre_una_nueva(base: str) -> None:
    sesion = _sesion(2)
    for _ in range(2):
        with pytest.raises(SesionRechazada):
            buscar_sesion(base, sesion.session_id)
    abrir_sesion(base, sesion)
    assert buscar_sesion(base, sesion.session_id.upper()) == sesion


def test_certificado_por_la_api(base: str) -> None:
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[obtener_database_url] = lambda: base
    clienta, interna = _sesion(1), _sesion(1, "interno")
    abrir_sesion(base, clienta)
    abrir_sesion(base, interna)

    def pedir(credito_id: int, sesion: Sesion) -> Any:
        return api.get(f"/certificados/{credito_id}", headers={"X-Session-Id": sesion.session_id})

    with TestClient(app) as api:
        propio = pedir(2, clienta)
        ajeno, inexistente = pedir(3, clienta), pedir(999_999, clienta)
        rechazadas = [pedir(1, interna), pedir(1, _sesion(1))]
    assert propio.status_code == 200
    assert propio.content.startswith(b"%PDF-")
    assert ajeno.status_code == inexistente.status_code == 404
    assert ajeno.json() == inexistente.json()
    assert [r.status_code for r in rechazadas] == [403, 403]
