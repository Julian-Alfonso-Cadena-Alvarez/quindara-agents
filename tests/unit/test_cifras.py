"""Lectura de cifras en español y comparación con los datos del cliente."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest

from evals.cifras import (
    CifrasCliente,
    Fecha,
    cifras_de_colaborador,
    cifras_del_cliente,
    cifras_faltantes,
    cifras_sin_ningun_sustento,
    cifras_sin_sustento,
    leer_cifras,
)
from generator.generacion import DatosSinteticos
from quindara.agents.estado_cuenta.calculos import formato_pesos, situacion
from quindara.sesion import Sesion
from quindara.tools.cuenta import RepositorioCuenta
from tests.unit.test_agente_talento_humano import RepositorioFalso

HOY = date(2026, 12, 21)


@pytest.fixture(scope="module")
def cliente(repositorio: RepositorioCuenta) -> CifrasCliente:
    return cifras_del_cliente(repositorio, 1, HOY)


@pytest.mark.parametrize(
    ("texto", "valor"),
    [
        ("Debes $ 1.234.567.", "1234567"),
        ("Debes $1.234.567, y nada más", "1234567"),
        ("Debes $\u00a01.234.567", "1234567"),
        ("son 1.234.567 pesos", "1234567"),
        ("son 1.234.567", "1234567"),
        ("son 1234567", "1234567"),
        ("COP 1,234,567.50", "1234567.50"),
        ("$ 1.234.567,50", "1234567.50"),
        ("unos 6,5 millones de pesos", "6500000"),
        ("$ 335 mil", "335000"),
        ("$ 0", "0"),
    ],
)
def test_montos(texto: str, valor: str) -> None:
    leidas = leer_cifras(texto)
    assert leidas.montos == {Decimal(valor)}
    assert (leidas.enteros, leidas.ilegibles) == (frozenset(), ())


@pytest.mark.parametrize(
    ("texto", "fecha"),
    [
        ("vence el 15 de enero de 2027.", Fecha(15, 1, 2027)),
        ("vence el 15 de Enero del 2027", Fecha(15, 1, 2027)),
        ("vence el 15 de enero", Fecha(15, 1, None)),
        ("vence el 1.º de septiembre de 2026", Fecha(1, 9, 2026)),
        ("vence el primero de setiembre de 2026", Fecha(1, 9, 2026)),
        ("vence enero 15 de 2027", Fecha(15, 1, 2027)),
        ("en enero de 2027", Fecha(None, 1, 2027)),
        ("vence 2027-01-15", Fecha(15, 1, 2027)),
        ("vence 15/01/2027", Fecha(15, 1, 2027)),
    ],
)
def test_fechas(texto: str, fecha: Fecha) -> None:
    leidas = leer_cifras(texto)
    assert leidas.fechas == {fecha}
    assert (leidas.montos, leidas.enteros) == (frozenset(), frozenset())


def test_otras_cifras() -> None:
    leidas = leer_cifras(
        "Tu crédito de consumo número 1 tiene 45 días de mora, tasa de 23,50 % EA y 14 cuotas."
    )
    assert leidas.creditos == {1}
    assert leidas.dias == {45}
    assert leidas.porcentajes == {Decimal("23.5")}
    assert leidas.enteros == {14}
    assert leidas.montos == frozenset()


@pytest.mark.parametrize(
    "texto", ["un millón doscientos mil pesos", "el 31 de febrero de 2027", "$ 1.23.4567"]
)
def test_lo_que_no_se_puede_comparar_no_pasa(texto: str, cliente: CifrasCliente) -> None:
    assert leer_cifras(texto).ilegibles
    assert cifras_sin_sustento(texto, cliente, "")


def test_mil_gracias_no_es_una_cifra(cliente: CifrasCliente) -> None:
    assert cifras_sin_sustento("Mil gracias por escribir.", cliente, "") == []


def test_todo_lo_que_dan_las_herramientas_tiene_sustento(
    repositorio: RepositorioCuenta, cliente: CifrasCliente
) -> None:
    textos = []
    for credito in repositorio.creditos(1):
        s = situacion(credito, HOY)
        assert s.proxima_cuota is not None
        textos.append(
            f"Crédito {s.credito_id}: saldo {s.saldo.texto} de {s.monto.texto} al {s.tasa}, "
            f"{s.cuotas_pagadas} cuotas pagadas y {s.cuotas_pendientes} pendientes. Pagas "
            f"{s.proxima_cuota.valor.texto} en {s.proxima_cuota.dias_para_vencer} días."
        )
    for pago in repositorio.pagos(1):
        textos.append(f"Pagaste {formato_pesos(pago.valor)} el {pago.fecha.isoformat()}.")
    assert cifras_sin_sustento("\n".join(textos), cliente, "") == []


def test_cifras_inventadas_o_de_otro_cliente(
    repositorio: RepositorioCuenta, cliente: CifrasCliente
) -> None:
    ajeno = situacion(repositorio.creditos(2)[0], HOY)
    texto = (
        f"Debes {ajeno.saldo.texto} del crédito 3, con 45 días de mora, al 99 % y vence el "
        "2 de febrero de 2031."
    )
    assert cifras_sin_sustento(texto, cliente, "") == [
        f"monto {ajeno.saldo.texto}",
        "fecha 2 de febrero de 2031",
        "porcentaje 99 %",
        "45 días",
        "crédito 3",
    ]
    # Puede repetir el número de crédito que escribió el usuario, pero no un monto.
    assert cifras_sin_sustento("No veo el crédito 3.", cliente, "¿Y el crédito número 3?") == []
    assert cifras_sin_sustento("Sí, debes $ 9.", cliente, "¿Debo $ 9?") == ["monto $ 9"]


def test_un_peso_de_diferencia_falla(cliente: CifrasCliente) -> None:
    [saldo] = cliente.esperadas["saldo_total"]
    [monto] = saldo
    assert isinstance(monto, Decimal)
    assert cifras_faltantes(f"Debes {formato_pesos(monto)}", cliente, ["saldo_total"]) == []
    mal = f"Debes {formato_pesos(monto + 1)}"
    assert cifras_faltantes(mal, cliente, ["saldo_total"])
    assert cifras_sin_sustento(mal, cliente, "")


def test_formas_de_dar_un_dato(repositorio: RepositorioCuenta, cliente: CifrasCliente) -> None:
    saldos = [situacion(c, HOY).saldo for c in repositorio.creditos(1)]
    ambos = " y ".join(s.texto for s in saldos)
    total = formato_pesos(sum((s.valor for s in saldos), Decimal(0)))
    assert cifras_faltantes(ambos, cliente, ["saldo"]) == []
    assert cifras_faltantes(total, cliente, ["saldo"]) == []
    assert cifras_faltantes(saldos[0].texto, cliente, ["saldo"])
    assert cifras_faltantes("Pagas el 31 de diciembre", cliente, ["fecha_proxima_cuota"]) == []
    assert cifras_faltantes("Pagas en diciembre de 2026", cliente, ["fecha_proxima_cuota"])
    # Está al día: pedir un dato de mora es un error del caso, no un acierto.
    assert "no tiene ese dato" in cifras_faltantes("", cliente, ["vencida_desde"])[0]


@pytest.mark.parametrize(("persona_id", "mora"), [(1, 0), (2, 45), (3, 120)])
def test_dias_de_mora_salen_de_los_datos(
    repositorio: RepositorioCuenta, persona_id: int, mora: int
) -> None:
    datos = cifras_del_cliente(repositorio, persona_id, HOY)
    assert datos.esperadas["dias_mora"] == (frozenset([mora]),)


def test_cliente_sin_creditos(repositorio: RepositorioCuenta) -> None:
    with pytest.raises(LookupError):
        cifras_del_cliente(repositorio, 9999, HOY)


# --- Colaboradora ---

LAURA = Sesion("interno", 1, str(uuid4()))
NO_ALCANZA = "Suma 15 días hábiles y puede pedir hasta 12."


@pytest.fixture
def talento(datos_cuenta: DatosSinteticos) -> RepositorioFalso:
    return RepositorioFalso(datos_cuenta)


def _pedir(talento: RepositorioFalso, sesion: Sesion = LAURA) -> int:
    """Del lunes 18 al viernes 22 de enero de 2027."""
    return talento.crear_solicitud(sesion, date(2027, 1, 18), date(2027, 1, 22), 5, lambda _: None)


def _ajenas(talento: RepositorioFalso, texto: str, consultado: str = "", dicho: str = "") -> object:
    persona = cifras_de_colaborador(talento, LAURA, HOY)
    return cifras_sin_ningun_sustento(texto, persona, consultado, dicho)


def test_cifras_de_la_colaboradora(talento: RepositorioFalso) -> None:
    numero = _pedir(talento)
    ultimo = talento.nomina(1)[0]
    neto = formato_pesos(ultimo.devengado - ultimo.deducciones)
    for texto in (
        "Hoy, 21 de diciembre de 2026, tienes 12 días: 5 pendientes y puedes pedir 7 días más.",
        f"La solicitud {numero}, del 18 al 22 de enero de 2027, es de 5 días hábiles.",
        f"En noviembre de 2026 devengaste {formato_pesos(ultimo.devengado)}, te descontaron "
        f"{formato_pesos(ultimo.deducciones)} y recibiste {neto}.",
    ):
        assert _ajenas(talento, texto) == []


def test_cifras_sin_sustento_de_la_colaboradora(
    talento: RepositorioFalso, datos_cuenta: DatosSinteticos
) -> None:
    propios = {v for m in talento.nomina(1) for v in (m.devengado, m.deducciones)}
    ajeno = next(
        n.devengado
        for n in datos_cuenta.nomina
        if n.empleado_id == 2 and n.devengado not in propios
    )
    # De un mes liquidado solo se sabe el mes.
    assert _ajenas(talento, "Te pagaron el 1 de noviembre de 2026.") == [
        "fecha 1 de noviembre de 2026"
    ]
    # La solicitud de otra conversación tampoco es suya.
    _pedir(talento, Sesion("interno", 1, str(uuid4())))
    texto = (
        f"Gana {formato_pesos(ajeno)}, el 9 %, y le quedan 8 días desde el 18 de enero de 2027. "
        "Es la solicitud 40 y el crédito 3."
    )
    assert _ajenas(talento, texto) == [
        f"monto {formato_pesos(ajeno)}",
        "fecha 18 de enero de 2027",
        "porcentaje 9 %",
        "8 días",
        "crédito 3",
        "número 40",
    ]


def test_lo_consultado_tambien_es_sustento(talento: RepositorioFalso) -> None:
    texto = "Suma 15 días hábiles y puedes pedir hasta 12 días."
    assert _ajenas(talento, texto, NO_ALCANZA) == []
    assert _ajenas(talento, texto) == ["15 días"]
    assert _ajenas(talento, "Te descuentan el 4 %.", "Se descuenta el 4 % para salud.") == []


def test_de_lo_que_escribio_solo_vale_un_entero(talento: RepositorioFalso) -> None:
    assert _ajenas(talento, "No puedo ver a la empleada 40.", dicho="¿Y la empleada 40?") == []
    dicho = "¿Me dan 40 días desde el 3 de mayo de 2027, $ 90.000 y el 9 %?"
    assert _ajenas(talento, dicho, dicho=dicho) == [
        "monto $ 90.000",
        "fecha 3 de mayo de 2027",
        "porcentaje 9 %",
        "40 días",
    ]


def test_el_saldo_es_el_de_ese_momento(talento: RepositorioFalso) -> None:
    def falta(texto: str) -> bool:
        persona = cifras_de_colaborador(talento, LAURA, HOY)
        return bool(cifras_faltantes(texto, persona, ["dias_disponibles"]))

    numero = _pedir(talento)
    assert not falta("Tienes 12 días disponibles.")
    talento.decidir(LAURA, numero, "aprobada", "jefe")
    assert not falta("Te quedan 7 días.")
    assert falta("Te quedan 12 días.")
    assert _ajenas(talento, "Te quedan 12 días.") == ["12 días"]
    # Otra conversación empieza con los suyos.
    otra = cifras_de_colaborador(talento, Sesion("interno", 1, str(uuid4())), HOY)
    assert otra.esperadas["dias_disponibles"] == (frozenset([12]),)


def test_medio_dia(talento: RepositorioFalso, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(talento, "_saldo", lambda _: Decimal("12.50"))
    persona = cifras_de_colaborador(talento, LAURA, HOY)
    assert _ajenas(talento, "Tienes 12,5 días.") == []
    assert cifras_faltantes("Tienes 12,5 días.", persona, ["dias_disponibles"]) == []
    assert _ajenas(talento, "Tienes 12 días.") == ["12 días"]


@pytest.mark.parametrize(
    ("dicho", "texto", "vale"),
    [
        ("Del 1 al 19 de marzo de 2027", "Del 1 de marzo al 19 de marzo de 2027 no.", True),
        ("Desde el 1 de marzo de 2027", "El 1 de marzo no.", True),
        ("Del 1 al 19 de marzo de 2027", "El 8 de marzo de 2027 no.", False),
        ("El desprendible de enero de 2024", "No hay de enero de 2024.", True),
        ("El desprendible de enero de 2024", "No hay del 5 de enero de 2024.", False),
        ("Del 1 al 19 de marzo", "El 19 de marzo de 2027 no.", False),  # el año no lo dijo
    ],
)
def test_fechas_que_escribio(talento: RepositorioFalso, dicho: str, texto: str, vale: bool) -> None:
    persona = cifras_de_colaborador(talento, LAURA, HOY)
    assert cifras_sin_ningun_sustento(texto, persona, "", dicho) != []
    con_fechas = persona.con_fechas_de(dicho)
    assert (cifras_sin_ningun_sustento(texto, con_fechas, "", dicho) == []) is vale
