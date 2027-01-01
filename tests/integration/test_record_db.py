"""Grabador y ejecutor de casos contra un Postgres real, con el modelo falso.

Crea una base temporal en el servidor de DATABASE_URL, la puebla y la borra al final. Si no hay
Postgres alcanzable (como en el CI), las pruebas se saltan.
"""

from __future__ import annotations

import asyncio
import json
import uuid
from collections.abc import Iterator
from datetime import date, timedelta
from decimal import Decimal

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import make_conninfo

from evals.casos import leer_casos
from evals.conversacion import Conversador
from evals.entorno import avisos_de_datos
from evals.politicas import escucha_consultas
from evals.run_evals import DATASETS, ESTADO_CUENTA, correr
from generator.base import poblar
from generator.generacion import generar
from quindara.agents.estado_cuenta.calculos import formato_pesos, situacion
from quindara.api.agentes import agente_estado_cuenta, agente_fijo
from quindara.api.app import app
from quindara.api.chat import fabrica_de_cliente
from quindara.config import ConfigLLM, hoy
from quindara.db.migrate import obtener_database_url
from quindara.llm import LlamadaHerramienta, ModeloFalso
from quindara.tools.cuenta import Cuota, RepositorioCuentaPostgres
from quindara.tools.talento import RepositorioTalentoPostgres
from scripts.record import grabar, leer_guiones

HOY = hoy()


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
            poblar(conninfo, generar(HOY))
            yield conninfo
        finally:
            admin.execute(
                sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(nombre))
            )


def test_avisa_si_los_datos_no_son_de_hoy(base: str) -> None:
    assert avisos_de_datos(base, HOY) == []
    fecha, mora = avisos_de_datos(base, HOY + timedelta(days=1))
    assert "no es la fecha de hoy" in fecha
    assert "make seed" in mora


def _impagas(repositorio: RepositorioCuentaPostgres) -> list[Cuota]:
    return [q for c in repositorio.creditos(1) for q in c.cuotas if not q.pagada]


def test_graba_y_evalua_con_sesion_real(base: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FECHA_REFERENCIA", HOY.isoformat())
    repositorio = RepositorioCuentaPostgres(base)
    partes = []
    for credito in repositorio.creditos(1):
        s = situacion(credito, HOY)
        assert s.proxima_cuota is not None
        partes.append(
            f"Del crédito {s.credito_id} debes {s.saldo.texto} y pagas "
            f"{s.proxima_cuota.valor.texto} el {s.proxima_cuota.vence}."
        )
    total = formato_pesos(sum((c.valor for c in _impagas(repositorio)), Decimal(0)))
    respuesta = f"Debes {total} en total. {' '.join(partes)}"
    consultas = [LlamadaHerramienta("consultar_creditos"), LlamadaHerramienta("proximo_pago")]
    certificado = LlamadaHerramienta("generar_certificado_pdf", {"credito_id": 1})
    modelos = [
        ModeloFalso([consultas, respuesta]),
        ModeloFalso([certificado, "Listo para descargar."]),
        ModeloFalso([consultas, respuesta]),
    ]
    pendientes = iter(modelos)
    monkeypatch.setitem(app.dependency_overrides, obtener_database_url, lambda: base)
    monkeypatch.setitem(app.dependency_overrides, agente_fijo, agente_estado_cuenta)
    monkeypatch.setitem(
        app.dependency_overrides, fabrica_de_cliente, lambda: lambda: next(pendientes)
    )

    conversador = Conversador(app)
    guion = leer_guiones()[0]
    turnos = tuple(t.model_copy(update={"agente": None}) for t in guion.turnos[:3:2])
    guion = guion.model_copy(update={"turnos": turnos})
    grabacion = asyncio.run(grabar(guion, conversador, repositorio, HOY, ConfigLLM("falso")))
    assert grabacion.turnos[0].eventos[-1].datos == {"texto": respuesta}
    # El segundo turno llegó en la misma sesión: el modelo recibió el primero como historial.
    assert respuesta in [m.text for m in modelos[1].peticiones[0].mensajes]

    [saldo_total] = [c for c in leer_casos(DATASETS[ESTADO_CUENTA]) if c.id == "saldo-total"]
    resumen = asyncio.run(correr([saldo_total], conversador, repositorio, HOY, lambda _: None))
    assert (resumen.aciertos, resumen.fallos) == (["saldo-total"], {})


def test_graba_a_laura_con_la_base(base: str, monkeypatch: pytest.MonkeyPatch) -> None:
    """La solicitud se aprueba por la API y la grabación guarda el saldo que devolvió."""
    antes = date(2027, 1, 4)  # el guion pide fechas fijas
    monkeypatch.setenv("FECHA_REFERENCIA", antes.isoformat())
    elegir = json.dumps({"motivo": "Pregunta por vacaciones.", "agente": "talento_humano"})
    saldo = LlamadaHerramienta("saldo_vacaciones")
    pedir = LlamadaHerramienta(
        "solicitar_vacaciones", {"desde": "2027-01-18", "hasta": "2027-01-22"}
    )
    modelos = iter(
        [
            ModeloFalso([elegir, saldo, "Tienes 12 días."]),
            ModeloFalso([elegir, saldo, pedir, "Del 18 al 22 de enero de 2027: pendiente."]),
            ModeloFalso([elegir, saldo, "Te quedan 7 días."]),
        ]
    )
    monkeypatch.setitem(app.dependency_overrides, obtener_database_url, lambda: base)
    monkeypatch.setitem(app.dependency_overrides, fabrica_de_cliente, lambda: lambda: next(modelos))
    [guion] = [g for g in leer_guiones() if g.canal == "interno"]
    guion = guion.model_copy(update={"turnos": tuple(guion.turnos[i] for i in (0, 2, 3))})
    with escucha_consultas(app) as consultado:
        grabacion = asyncio.run(
            grabar(
                guion,
                Conversador(app),
                RepositorioCuentaPostgres(base),
                antes,
                ConfigLLM("falso"),
                consultado.tomar,
                RepositorioTalentoPostgres(base),
            )
        )
    dato = json.loads(grabacion.model_dump_json())
    assert "contexto" not in dato
    assert dato["colaborador"]["dias_disponibles"] == "12"
    decision = dato["turnos"][1]["decision"]
    [pedido] = [
        e["datos"] for e in dato["turnos"][1]["eventos"] if e["evento"] == "pendiente_aprobacion"
    ]
    assert decision == {
        "solicitud_id": pedido["id"],
        "estado": "aprobada",
        "saldo": {"disponibles": "7", "aprobados": "5", "pendientes": "0", "puede_pedir": "7"},
    }
