"""Lectura de cifras en español y comparación con los datos del cliente."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest

from evals.cifras import (
    CifrasCliente,
    Fecha,
    cifras_del_cliente,
    cifras_faltantes,
    cifras_sin_sustento,
    leer_cifras,
)
from quindara.agents.estado_cuenta.calculos import formato_pesos, situacion
from quindara.tools.cuenta import RepositorioCuenta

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
