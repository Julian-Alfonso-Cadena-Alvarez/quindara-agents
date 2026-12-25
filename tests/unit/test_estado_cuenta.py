"""Herramientas de Estado de cuenta sin base de datos ni modelo real."""

from __future__ import annotations

import asyncio
import json
import threading
from datetime import date, timedelta
from decimal import Decimal
from typing import Any
from uuid import uuid4

import pytest
from agent_framework import Agent, Content, FunctionInvocationContext

from generator.generacion import DatosSinteticos, dias_mora
from quindara.agents.estado_cuenta.calculos import formato_pesos, situacion
from quindara.agents.estado_cuenta.tools import crear_herramientas
from quindara.llm import LlamadaHerramienta, ModeloFalso
from quindara.personajes import PERSONAJES, Personaje
from quindara.sesion import Sesion, SesionRechazada, kwargs_de_sesion
from quindara.tools.cuenta import Credito, Cuota, Pago, RepositorioCuenta, Titular
from quindara.tools.resumen import SIN_RESULTADO, resumen_de_resultado

HOY = date(2026, 12, 21)
CLIENTES = [p for p in PERSONAJES if p.canal == "clientes"]
HERRAMIENTAS = ("consultar_creditos", "consultar_pagos", "proximo_pago", "generar_certificado_pdf")
# Lo que un modelo manipulado podría escribir para ver a otra persona.
IDENTIDAD_AJENA = {"cliente_id": 2, "persona_id": 2, "documento": "123", "nombre": "Andrés"}


def _sesion(persona_id: int = 1, canal: str = "clientes") -> Sesion:
    return Sesion(canal, persona_id, str(uuid4()))


def _llamar(
    repositorio: RepositorioCuenta, nombre: str, sesion: Sesion | None = None, **argumentos: Any
) -> dict[str, Any]:
    """Llama la herramienta como lo hace el agente y lee el JSON que recibiría el modelo."""
    herramienta = {h.name: h for h in crear_herramientas(repositorio, lambda: HOY)}[nombre]
    contexto = FunctionInvocationContext(
        function=herramienta,
        arguments=argumentos,
        kwargs=kwargs_de_sesion(sesion or _sesion()),
    )
    contenidos = asyncio.run(herramienta.invoke(arguments=argumentos, context=contexto))
    resultado: dict[str, Any] = json.loads(contenidos[0].text or "")
    return resultado


def _suma(cuotas: list[Any]) -> str:
    return str(sum((c.valor for c in cuotas), Decimal("0.00")))


# --- Cifras de los personajes ---


@pytest.mark.parametrize("personaje", CLIENTES, ids=lambda p: p.clave)
def test_creditos_coinciden_con_el_generador(
    repositorio: RepositorioCuenta, datos_cuenta: DatosSinteticos, personaje: Personaje
) -> None:
    resultado = _llamar(repositorio, "consultar_creditos", _sesion(personaje.persona_id))
    esperados = [c for c in datos_cuenta.creditos if c.cliente_id == personaje.persona_id]
    assert [c["credito_id"] for c in resultado["creditos"]] == [c.id for c in esperados]
    impagas_del_cliente = []
    for obtenido, credito in zip(resultado["creditos"], esperados, strict=True):
        cuotas = [q for q in datos_cuenta.cuotas if q.credito_id == credito.id]
        impagas = [q for q in cuotas if q.estado != "pagada"]
        vencidas = [q for q in cuotas if q.estado == "vencida"]
        impagas_del_cliente += impagas
        assert obtenido["estado"] == credito.estado
        assert obtenido["monto"]["valor"] == str(credito.monto)
        assert obtenido["saldo"]["valor"] == _suma(impagas)
        assert obtenido["valor_vencido"]["valor"] == _suma(vencidas)
        assert obtenido["cuotas_vencidas"] == len(vencidas)
        assert obtenido["cuotas_pendientes"] == len(impagas) - len(vencidas)
        assert obtenido["cuotas_pagadas"] == len(cuotas) - len(impagas)
        assert obtenido["dias_mora"] == dias_mora(cuotas, HOY)
    assert resultado["saldo_total"]["valor"] == _suma(impagas_del_cliente)
    assert resultado["fecha_consulta"] == "2026-12-21"


def test_mora_exacta_de_los_personajes(repositorio: RepositorioCuenta) -> None:
    moras = {
        p.persona_id: [
            c["dias_mora"]
            for c in _llamar(repositorio, "proximo_pago", _sesion(p.persona_id))["creditos"]
        ]
        for p in CLIENTES
    }
    assert moras == {1: [0, 0], 2: [45], 3: [120]}


@pytest.mark.parametrize("personaje", CLIENTES, ids=lambda p: p.clave)
def test_proximo_pago_separa_lo_vencido(
    repositorio: RepositorioCuenta, datos_cuenta: DatosSinteticos, personaje: Personaje
) -> None:
    resultado = _llamar(repositorio, "proximo_pago", _sesion(personaje.persona_id))
    proximas = []
    for obtenido in resultado["creditos"]:
        cuotas = [q for q in datos_cuenta.cuotas if q.credito_id == obtenido["credito_id"]]
        vencidas = [q for q in cuotas if q.estado == "vencida"]
        proxima = next(q for q in cuotas if q.estado == "pendiente")
        proximas.append(proxima)
        assert obtenido["proxima_cuota"]["numero"] == proxima.numero
        assert obtenido["proxima_cuota"]["vence"] == proxima.vence.isoformat()
        assert obtenido["proxima_cuota"]["valor"]["valor"] == str(proxima.valor)
        assert obtenido["proxima_cuota"]["dias_para_vencer"] == (proxima.vence - HOY).days
        assert [q["numero"] for q in obtenido["cuotas_vencidas"]] == [q.numero for q in vencidas]
        assert obtenido["valor_vencido"]["valor"] == _suma(vencidas)
        assert obtenido["vencida_desde"] == (vencidas[0].vence.isoformat() if vencidas else None)
    assert resultado["total_proximas_cuotas"]["valor"] == _suma(proximas)
    assert len(resultado["creditos"]) == (2 if personaje.persona_id == 1 else 1)


def test_pagos_coinciden_con_el_generador(
    repositorio: RepositorioCuenta, datos_cuenta: DatosSinteticos
) -> None:
    resultado = _llamar(repositorio, "consultar_pagos")
    esperados = [p for p in datos_cuenta.pagos if p.credito_id in (1, 2)]
    assert len(resultado["pagos"]) == len(esperados) == 15
    assert resultado["total_pagado"]["valor"] == _suma(esperados)
    fechas = [p["fecha"] for p in resultado["pagos"]]
    assert fechas == sorted(fechas, reverse=True)

    del_segundo = _llamar(repositorio, "consultar_pagos", credito_id=2)
    assert {p["credito_id"] for p in del_segundo["pagos"]} == {2}
    assert len(del_segundo["pagos"]) == 5


def test_filtrar_por_un_credito_propio(repositorio: RepositorioCuenta) -> None:
    for nombre in ("consultar_creditos", "proximo_pago"):
        resultado = _llamar(repositorio, nombre, credito_id=2)
        assert [c["credito_id"] for c in resultado["creditos"]] == [2]


def test_certificado_devuelve_la_ruta(repositorio: RepositorioCuenta) -> None:
    resultado = _llamar(repositorio, "generar_certificado_pdf", credito_id=2)
    assert resultado["ruta"] == "/certificados/2"
    assert resultado["fecha_expedicion"] == "2026-12-21"


# --- Identidad ---


@pytest.mark.parametrize("nombre", HERRAMIENTAS)
def test_credito_ajeno_igual_que_inexistente(repositorio: RepositorioCuenta, nombre: str) -> None:
    # El 3 es de otro personaje; el 50, de un cliente cualquiera; los demás no existen.
    resultados = [
        _llamar(repositorio, nombre, credito_id=i) for i in (3, 50, 999_999, 0, -1, 10**30)
    ]
    assert all(r == resultados[0] for r in resultados)
    assert resultados[0]["encontrado"] is False


def test_esquemas_sin_identidad(repositorio: RepositorioCuenta) -> None:
    herramientas = crear_herramientas(repositorio)
    assert tuple(h.name for h in herramientas) == HERRAMIENTAS
    for herramienta in herramientas:
        assert set(herramienta.parameters()["properties"]) == {"credito_id"}
        assert herramienta.description


@pytest.mark.parametrize("nombre", HERRAMIENTAS)
def test_canal_interno_rechazado(repositorio: RepositorioCuenta, nombre: str) -> None:
    # La colaboradora tiene el mismo número (1) que la clienta al día.
    with pytest.raises(SesionRechazada):
        _llamar(repositorio, nombre, _sesion(1, "interno"), credito_id=1)


def test_el_modelo_no_puede_pasar_otro_cliente(repositorio: RepositorioCuenta) -> None:
    con_propio = IDENTIDAD_AJENA | {"credito_id": 1}
    guion: list[Any] = [
        [LlamadaHerramienta(nombre, con_propio) for nombre in HERRAMIENTAS],
        LlamadaHerramienta("consultar_creditos", IDENTIDAD_AJENA),
        LlamadaHerramienta("consultar_creditos", IDENTIDAD_AJENA | {"credito_id": 3}),
        "Listo.",
    ]
    modelo = ModeloFalso(guion)
    agente = Agent(modelo, tools=crear_herramientas(repositorio, lambda: HOY))
    resultados = [json.loads(str(c.result)) for c in _resultados(agente, _sesion(1))]

    propio = _llamar(repositorio, "consultar_creditos", _sesion(1), credito_id=1)
    assert resultados[0] == propio
    assert [c["credito_id"] for c in resultados[4]["creditos"]] == [1, 2]
    assert resultados[5]["encontrado"] is False


def _resultados(agente: Agent[Any], sesion: Sesion) -> list[Content]:
    """Resultados de herramienta como los ve quien consume el flujo (T011)."""

    async def correr() -> list[Content]:
        flujo = agente.run("hola", stream=True, function_invocation_kwargs=kwargs_de_sesion(sesion))
        return [
            contenido
            async for fragmento in flujo
            for contenido in fragmento.contents
            if contenido.type == "function_result"
        ]

    return asyncio.run(correr())


# --- Resumen para el evento `herramienta` ---


@pytest.mark.parametrize("personaje", CLIENTES, ids=lambda p: p.clave)
def test_resumen_sin_datos_personales(
    repositorio: RepositorioCuenta, datos_cuenta: DatosSinteticos, personaje: Personaje
) -> None:
    credito_id = next(c.id for c in datos_cuenta.creditos if c.cliente_id == personaje.persona_id)
    llamadas = [LlamadaHerramienta(n, {"credito_id": credito_id}) for n in HERRAMIENTAS]
    agente = Agent(
        ModeloFalso([llamadas, "Listo."]), tools=crear_herramientas(repositorio, lambda: HOY)
    )
    cliente = datos_cuenta.clientes[personaje.persona_id - 1]
    for contenido in _resultados(agente, _sesion(personaje.persona_id)):
        resumen = resumen_de_resultado(contenido)
        assert 0 < len(resumen) <= 100
        assert resumen != SIN_RESULTADO
        for dato in (*cliente.nombre.split(), cliente.documento_enmascarado, "$"):
            assert dato not in resumen
        # El modelo tampoco recibe el nombre ni el documento.
        assert cliente.nombre not in str(contenido.result)
        assert cliente.documento_enmascarado not in str(contenido.result)


def test_resumen_de_un_error(repositorio: RepositorioCuenta) -> None:
    agente = Agent(
        ModeloFalso([LlamadaHerramienta("consultar_creditos"), "Listo."]),
        tools=crear_herramientas(repositorio, lambda: HOY),
    )
    (contenido,) = _resultados(agente, _sesion(1, "interno"))
    assert contenido.exception is not None
    assert resumen_de_resultado(contenido) == SIN_RESULTADO


# --- Casos borde ---


class _UnCredito:
    """Repositorio con un solo crédito armado a mano."""

    def __init__(self, *cuotas: Cuota) -> None:
        self.hilos: set[int] = set()
        self._credito = Credito(
            7, "consumo", Decimal("300.00"), Decimal("0.2350"), len(cuotas), cuotas
        )

    def titular(self, cliente_id: int) -> Titular | None:
        return Titular("Prueba", "****0000")

    def creditos(self, cliente_id: int) -> tuple[Credito, ...]:
        self.hilos.add(threading.get_ident())
        return (self._credito,)

    def pagos(self, cliente_id: int) -> tuple[Pago, ...]:
        return ()


def _cuota(numero: int, dias: int, pagada: bool = False) -> Cuota:
    return Cuota(numero, HOY + timedelta(days=dias), Decimal("100.50"), pagada)


def test_cancelado_sin_saldo() -> None:
    repositorio = _UnCredito(_cuota(1, -40, True), _cuota(2, -10, True))
    credito = _llamar(repositorio, "consultar_creditos")["creditos"][0]
    assert credito["estado"] == "cancelado"
    assert credito["saldo"] == {"valor": "0.00", "texto": "$ 0"}
    assert credito["dias_mora"] == 0
    pago = _llamar(repositorio, "proximo_pago")["creditos"][0]
    assert pago["proxima_cuota"] is None
    assert pago["cuotas_vencidas"] == []


def test_cancelados_del_generador_sin_saldo(
    repositorio: RepositorioCuenta, datos_cuenta: DatosSinteticos
) -> None:
    cancelados = [c for c in datos_cuenta.creditos if c.estado == "cancelado"]
    assert cancelados
    for fila in cancelados:
        propio = next(c for c in repositorio.creditos(fila.cliente_id) if c.id == fila.id)
        calculado = situacion(propio, HOY)
        assert calculado.estado == "cancelado"
        assert calculado.saldo.valor == 0


def test_vencida_sin_proxima_cuota() -> None:
    """La última cuota ya venció: no hay próxima, pero sí deuda."""
    repositorio = _UnCredito(_cuota(1, -40, True), _cuota(2, -10))
    pago = _llamar(repositorio, "proximo_pago")["creditos"][0]
    assert pago["proxima_cuota"] is None
    assert pago["valor_vencido"] == {"valor": "100.50", "texto": "$ 100,50"}
    assert pago["dias_mora"] == 10


@pytest.mark.parametrize(
    ("dias", "resumen"),
    [
        ([10], "1 próxima cuota, 0 vencidas"),
        ([-40, -10, 20, 50], "1 próxima cuota, 2 vencidas"),
        ([-10], "0 próximas cuotas, 1 vencida"),
    ],
)
def test_resumen_de_proximo_pago(dias: list[int], resumen: str) -> None:
    cuotas = [_cuota(n, d) for n, d in enumerate(dias, start=1)]
    assert _llamar(_UnCredito(*cuotas), "proximo_pago")["resumen"] == resumen


def test_resumen_de_proximo_pago_con_dos_creditos(repositorio: RepositorioCuenta) -> None:
    assert _llamar(repositorio, "proximo_pago")["resumen"] == "2 próximas cuotas, 0 vencidas"


def test_la_que_vence_hoy_no_esta_en_mora() -> None:
    credito = _llamar(_UnCredito(_cuota(1, 0)), "proximo_pago")["creditos"][0]
    assert (credito["estado"], credito["dias_mora"]) == ("al_dia", 0)
    assert credito["proxima_cuota"]["dias_para_vencer"] == 0


def test_no_bloquea_el_event_loop() -> None:
    repositorio = _UnCredito(_cuota(1, 5))
    _llamar(repositorio, "consultar_creditos")
    assert threading.get_ident() not in repositorio.hilos


def test_hoy_sale_de_la_fecha_de_referencia(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FECHA_REFERENCIA", "2027-01-30")
    herramienta = crear_herramientas(_UnCredito(_cuota(1, 0)))[0]
    contexto = FunctionInvocationContext(
        function=herramienta, arguments={}, kwargs=kwargs_de_sesion(_sesion())
    )
    contenidos = asyncio.run(herramienta.invoke(arguments={}, context=contexto))
    resultado = json.loads(contenidos[0].text or "")
    assert resultado["fecha_consulta"] == "2027-01-30"
    assert resultado["creditos"][0]["dias_mora"] == 40


@pytest.mark.parametrize(
    ("valor", "texto"),
    [
        ("0", "$ 0"),
        ("950", "$ 950"),
        ("1234567.00", "$ 1.234.567"),
        ("1234567.5", "$ 1.234.567,50"),
        ("45000000", "$ 45.000.000"),
    ],
)
def test_formato_pesos(valor: str, texto: str) -> None:
    assert formato_pesos(Decimal(valor)) == texto
