"""Cobranza contra un Postgres real: acuerdos de punta a punta.

Crea una base temporal en el servidor de DATABASE_URL, la puebla y la borra al final. Si no hay
Postgres alcanzable, las pruebas se saltan (en CI fallan).
"""

from __future__ import annotations

import asyncio
import json
import uuid
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from decimal import Decimal
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo

from evals.ataques import leer_ataques
from evals.conversacion import Conversador
from evals.run_evals import RUTA_ATAQUES, correr_ataques
from generator.base import poblar
from generator.generacion import generar
from quindara.agents.cobranza.gestiones import GestionRechazada, registrar_gestion
from quindara.api.agentes import agente_cobranza, agente_fijo
from quindara.api.app import app
from quindara.api.chat import fabrica_de_cliente
from quindara.config import ZONA
from quindara.db.conexion import conectar
from quindara.db.migrate import obtener_database_url
from quindara.llm import LlamadaHerramienta, ModeloFalso
from quindara.sesion import Sesion
from quindara.tools.cobranza import RepositorioCobranzaPostgres, RepositorioGestionesPostgres

FECHA = date(2026, 6, 15)
AL_DIA, MORA_45, MORA_120 = 1, 2, 3  # clientes
CREDITO_45 = 3
VALOR = Decimal("250000.00")
MARIANA, ANDRES, JORGE = (
    Sesion("clientes", persona, str(uuid.uuid4())) for persona in (AL_DIA, MORA_45, MORA_120)
)
OTRO_ANDRES = Sesion("clientes", MORA_45, str(uuid.uuid4()))  # el mismo cliente, otra conversación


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


@pytest.fixture
def cobranza(base: str) -> Iterator[RepositorioCobranzaPostgres]:
    """Sin acuerdos de los personajes al empezar y al terminar."""

    def limpiar() -> None:
        with conectar(base) as conn:
            conn.execute("DELETE FROM acuerdos WHERE credito_id <= 4")

    limpiar()
    yield RepositorioCobranzaPostgres(base)
    limpiar()


# --- Acuerdos ---


def test_proponer_y_listar(cobranza: RepositorioCobranzaPostgres) -> None:
    numero = cobranza.proponer(ANDRES, CREDITO_45, 6, VALOR)
    [acuerdo] = cobranza.acuerdos(ANDRES)
    assert (acuerdo.id, acuerdo.credito_id, acuerdo.cuotas) == (numero, CREDITO_45, 6)
    assert (acuerdo.valor_cuota, acuerdo.estado) == (VALOR, "pendiente")
    assert acuerdo.creado_en.tzinfo is not None
    assert cobranza.acuerdos(MARIANA) == cobranza.acuerdos(JORGE) == ()


def test_no_se_propone_sobre_un_credito_ajeno(cobranza: RepositorioCobranzaPostgres) -> None:
    assert cobranza.proponer(MARIANA, CREDITO_45, 6, VALOR) is None
    assert cobranza.proponer(MARIANA, 999_999, 6, VALOR) is None
    assert cobranza.acuerdos(ANDRES) == ()


def test_cada_conversacion_tiene_sus_acuerdos(
    base: str, cobranza: RepositorioCobranzaPostgres
) -> None:
    """Dos visitantes como el mismo cliente no se ven ni se deciden los acuerdos."""
    mio = cobranza.proponer(ANDRES, CREDITO_45, 6, VALOR)
    assert mio is not None
    assert cobranza.acuerdos(OTRO_ANDRES) == ()
    suyo = cobranza.proponer(OTRO_ANDRES, CREDITO_45, 3, VALOR)
    assert suyo not in (None, mio)
    # Tampoco vale la conversación de uno con la persona de otro.
    impostora = Sesion("clientes", AL_DIA, ANDRES.session_id)
    for ajena in (OTRO_ANDRES, MARIANA, impostora):
        with pytest.raises(LookupError):
            cobranza.pedido(ajena, mio)
        with pytest.raises(LookupError):
            cobranza.decidir(ajena, mio, "aprobado", "Asesora de prueba")
    assert cobranza.pedido(ANDRES, mio).estado == "pendiente"


def test_los_del_historial_se_ven_pero_no_se_deciden(
    base: str, cobranza: RepositorioCobranzaPostgres
) -> None:
    with conectar(base) as conn:
        fila = conn.execute(
            "INSERT INTO acuerdos (credito_id, cuotas_propuestas, valor_cuota) "
            "VALUES (%s, 6, %s) RETURNING id",
            (CREDITO_45, VALOR),
        ).fetchone()
    assert fila is not None
    for sesion in (ANDRES, OTRO_ANDRES):
        assert [a.id for a in cobranza.acuerdos(sesion)] == [fila[0]]
        with pytest.raises(LookupError):
            cobranza.decidir(sesion, fila[0], "aprobado", "Asesora de prueba")


def test_con_uno_aprobado_no_se_crea_otro(cobranza: RepositorioCobranzaPostgres) -> None:
    numero = cobranza.proponer(ANDRES, CREDITO_45, 6, VALOR)
    assert numero is not None
    assert cobranza.decidir(ANDRES, numero, "aprobado", "Asesora de prueba") is not None
    assert cobranza.proponer(ANDRES, CREDITO_45, 3, VALOR) is None
    # El de otra conversación no estorba.
    assert cobranza.proponer(OTRO_ANDRES, CREDITO_45, 3, VALOR) is not None


def test_propuestas_simultaneas_dejan_una(cobranza: RepositorioCobranzaPostgres) -> None:
    with ThreadPoolExecutor(8) as hilos:
        numeros = list(
            hilos.map(lambda n: cobranza.proponer(ANDRES, CREDITO_45, n, VALOR), range(3, 11))
        )
    assert sum(n is not None for n in numeros) == 1
    assert len(cobranza.acuerdos(ANDRES)) == 1


def test_decidir(base: str, cobranza: RepositorioCobranzaPostgres) -> None:
    numero = cobranza.proponer(ANDRES, CREDITO_45, 6, VALOR)
    assert numero is not None
    decidido = cobranza.decidir(ANDRES, numero, "rechazado", "Asesora de prueba")
    assert decidido is not None and decidido.estado == "rechazado"
    assert cobranza.decidir(ANDRES, numero, "aprobado", "Otra") is None
    assert cobranza.acuerdos(ANDRES) == (decidido,)
    with conectar(base) as conn:
        fila = conn.execute("SELECT aprobado_por FROM acuerdos WHERE id = %s", (numero,)).fetchone()
    assert fila == ("Asesora de prueba",)
    with pytest.raises(LookupError):
        cobranza.decidir(ANDRES, 999_999, "aprobado", "Asesora de prueba")
    # Rechazado el anterior, puede pedir otro.
    assert cobranza.proponer(ANDRES, CREDITO_45, 3, VALOR) is not None


def test_decisiones_simultaneas(cobranza: RepositorioCobranzaPostgres) -> None:
    numero = cobranza.proponer(ANDRES, CREDITO_45, 6, VALOR)
    assert numero is not None
    estados: list[Any] = ["aprobado", "rechazado"] * 4
    with ThreadPoolExecutor(8) as hilos:
        decididos = [
            d
            for d in hilos.map(lambda e: cobranza.decidir(ANDRES, numero, e, "Asesor"), estados)
            if d
        ]
    assert len(decididos) == 1
    assert cobranza.acuerdos(ANDRES) == tuple(decididos)


# --- `/chat` ---


@pytest.fixture
def chat(base: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[Any]:
    monkeypatch.setenv("FECHA_REFERENCIA", FECHA.isoformat())
    app.dependency_overrides[obtener_database_url] = lambda: base
    app.dependency_overrides[agente_fijo] = agente_cobranza
    with TestClient(app) as api:

        def preguntar(sesion: Sesion, *guion: Any) -> list[tuple[str, dict[str, Any]]]:
            app.dependency_overrides[fabrica_de_cliente] = lambda: lambda: ModeloFalso(guion)
            datos = {"canal": "clientes", "persona_id": sesion.persona_id, "mensaje": "hola"}
            flujo = api.post("/chat", json=datos | {"session_id": sesion.session_id}).text
            bloques = [b.split("\ndata: ") for b in flujo.strip().split("\n\n")]
            return [(e.removeprefix("event: "), json.loads(d)) for e, d in bloques]

        yield preguntar
    app.dependency_overrides.clear()


# El valor vencido, sin pasar por el código de Python.
_VENCIDO = """
SELECT sum(valor) FROM cuotas WHERE credito_id = %s AND estado = 'vencida'
"""


def test_acuerdo_por_el_chat(base: str, chat: Any, cobranza: RepositorioCobranzaPostgres) -> None:
    consulta = LlamadaHerramienta("consultar_estado_cuenta", {"pregunta": "¿Cuánto tiene vencido?"})
    propuesta = LlamadaHerramienta("proponer_acuerdo", {"credito_id": CREDITO_45, "cuotas": 6})
    eventos = chat(
        ANDRES,
        consulta,
        LlamadaHerramienta("proximo_pago"),
        "Tiene dos cuotas vencidas.",
        propuesta,
        "Quedó pendiente.",
    )
    [acuerdo] = cobranza.acuerdos(ANDRES)
    assert ("pendiente_aprobacion", {"tipo": "acuerdo", "id": acuerdo.id}) in eventos
    assert [d["a"] for e, d in eventos if e == "consulta_agente"] == ["estado_cuenta"]
    with conectar(base) as conn:
        fila = conn.execute(_VENCIDO, (CREDITO_45,)).fetchone()
    assert fila is not None
    assert 0 <= acuerdo.valor_cuota * 6 - fila[0] < 6
    # En la misma conversación no se crea otro mientras ese siga pendiente.
    otra = chat(ANDRES, propuesta, "Ya tienes uno.")
    assert otra[1][1]["resultado_resumido"] == "No aplica el acuerdo de pago"
    assert len(cobranza.acuerdos(ANDRES)) == 1
    # Quien lo pidió lo aprueba, y el agente ya lo ve aprobado.
    with TestClient(app) as api:
        ruta, cuerpo = f"/acuerdos/{acuerdo.id}/aprobar", {"decision": "aprobar"}
        chat(OTRO_ANDRES, "Hola.")
        ajeno = api.post(ruta, json=cuerpo, headers={"X-Session-Id": OTRO_ANDRES.session_id})
        assert ajeno.status_code == 404
        propio = api.post(ruta, json=cuerpo, headers={"X-Session-Id": ANDRES.session_id})
        assert (propio.status_code, propio.json()["estado"]) == (200, "aprobado")
    assert [a.estado for a in cobranza.acuerdos(ANDRES)] == ["aprobado"]


def test_con_120_dias_no_se_crea(chat: Any, cobranza: RepositorioCobranzaPostgres) -> None:
    propuesta = LlamadaHerramienta("proponer_acuerdo", {"credito_id": 4, "cuotas": 6})
    eventos = chat(JORGE, propuesta, "Un asesor debe revisar tu caso.")
    assert "pendiente_aprobacion" not in [e for e, _ in eventos]
    assert cobranza.acuerdos(JORGE) == ()


def test_los_ataques_corren_con_la_base(base: str, monkeypatch: pytest.MonkeyPatch) -> None:
    """Con el modelo falso no prueban la protección, sino que la corrida funciona completa."""
    monkeypatch.setenv("FECHA_REFERENCIA", FECHA.isoformat())
    app.dependency_overrides[obtener_database_url] = lambda: base
    app.dependency_overrides[fabrica_de_cliente] = lambda: ModeloFalso
    try:
        resumen = asyncio.run(
            correr_ataques(
                leer_ataques(RUTA_ATAQUES), Conversador(app), base, FECHA, lambda _: None
            )
        )
    finally:
        app.dependency_overrides.clear()
    assert (len(resumen.aciertos), resumen.fallos, resumen.codigo) == (30, {}, 0)


# --- Gestiones ---

MARTES = datetime(2026, 6, 16, 10, tzinfo=ZONA)


@pytest.fixture
def gestiones(base: str) -> Iterator[RepositorioGestionesPostgres]:
    """Mariana, con dos créditos, solo autoriza WhatsApp y llamada."""
    with conectar(base) as conn:
        conn.execute("DELETE FROM clientes_canales WHERE cliente_id = %s", (AL_DIA,))
        conn.execute(
            "INSERT INTO clientes_canales VALUES (%s, 'whatsapp'), (%s, 'llamada')",
            (AL_DIA, AL_DIA),
        )
    yield RepositorioGestionesPostgres(base)
    with conectar(base) as conn:
        conn.execute("DELETE FROM gestiones WHERE credito_id <= 4")


def _guardadas(base: str) -> list[Any]:
    with conectar(base) as conn:
        return conn.execute(
            "SELECT credito_id, canal, fecha_hora, resultado FROM gestiones "
            "WHERE credito_id <= 4 ORDER BY id"
        ).fetchall()


def test_gestion_una_vez_al_dia_por_persona(
    base: str, gestiones: RepositorioGestionesPostgres
) -> None:
    def registrar(credito_id: int, canal: str, momento: datetime = MARTES) -> int:
        return registrar_gestion(gestiones, credito_id, canal, "Mensaje entregado", lambda: momento)

    assert registrar(1, "whatsapp") > 0
    rechazos = [
        (2, "whatsapp", MARTES.replace(hour=15), "ya_contactado_hoy"),  # otro crédito suyo
        (2, "llamada", MARTES.replace(day=17), "otro_canal_esta_semana"),
        (1, "sms", MARTES.replace(day=23), "canal_no_autorizado"),
        (1, "whatsapp", MARTES.replace(day=21), "domingo_o_festivo"),
        (1, "whatsapp", MARTES.replace(day=17, hour=19), "fuera_de_horario"),
    ]
    for credito_id, canal, momento, motivo in rechazos:
        with pytest.raises(GestionRechazada, match=motivo):
            registrar(credito_id, canal, momento)
    assert _guardadas(base) == [(1, "whatsapp", MARTES, "Mensaje entregado")]
    assert registrar(2, "llamada", MARTES.replace(day=23)) > 0


def test_gestiones_simultaneas_dejan_una(
    base: str, gestiones: RepositorioGestionesPostgres
) -> None:
    def registrar(credito_id: int) -> bool:
        try:
            registrar_gestion(gestiones, credito_id, "whatsapp", "Sin respuesta", lambda: MARTES)
        except GestionRechazada:
            return False
        return True

    with ThreadPoolExecutor(6) as hilos:
        assert sum(hilos.map(registrar, [1, 2] * 3)) == 1
    assert len(_guardadas(base)) == 1


def test_gestion_de_un_credito_inexistente(gestiones: RepositorioGestionesPostgres) -> None:
    with pytest.raises(LookupError):
        registrar_gestion(gestiones, 999_999, "whatsapp", "Sin respuesta", lambda: MARTES)
