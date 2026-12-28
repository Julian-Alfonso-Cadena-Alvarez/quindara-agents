"""Generador de datos sintéticos, sin base de datos."""

from __future__ import annotations

from collections import Counter
from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest

from generator.generacion import (
    TOTAL_ACUERDOS,
    TOTAL_CLIENTES,
    TOTAL_CREDITOS,
    TOTAL_EMPLEADOS,
    TOTAL_GESTIONES,
    TOTAL_PQRS,
    Cuota,
    DatosSinteticos,
    Nomina,
    dias_mora,
    estado_credito,
    generar,
    sumar_meses,
)
from generator.personajes import (
    DIAS_MORA_MAXIMO_ACUERDO,
)
from quindara import config
from quindara.config import fecha_referencia_desde_entorno, hoy
from quindara.festivos import es_festivo
from quindara.personajes import (
    CLIENTA_AL_DIA,
    CLIENTE_MORA_45,
    CLIENTE_MORA_120,
    COLABORADORA_VACACIONES,
)

FECHAS = [date(2026, 12, 21), date(2027, 3, 31), date(2028, 2, 29)]


@pytest.fixture(scope="module", params=FECHAS, ids=str)
def datos(request: pytest.FixtureRequest) -> DatosSinteticos:
    fecha: date = request.param
    return generar(fecha)


def _cuotas_por_cliente(datos: DatosSinteticos, cliente_id: int) -> list[Cuota]:
    creditos = {c.id for c in datos.creditos if c.cliente_id == cliente_id}
    return [cuota for cuota in datos.cuotas if cuota.credito_id in creditos]


def _cuotas_por_credito(datos: DatosSinteticos) -> dict[int, list[Cuota]]:
    resultado: dict[int, list[Cuota]] = {}
    for cuota in datos.cuotas:
        resultado.setdefault(cuota.credito_id, []).append(cuota)
    return resultado


def test_determinista_con_la_misma_fecha(datos: DatosSinteticos) -> None:
    assert generar(datos.fecha_referencia) == datos


def test_fechas_distintas_cambian_las_fechas_pero_no_los_clientes() -> None:
    primero, segundo = generar(FECHAS[0]), generar(FECHAS[1])
    assert primero.clientes == segundo.clientes
    assert primero.cuotas != segundo.cuotas


def test_volumenes(datos: DatosSinteticos) -> None:
    assert len(datos.clientes) == TOTAL_CLIENTES
    assert len(datos.creditos) == TOTAL_CREDITOS
    assert 5_500 <= len(datos.cuotas) <= 6_500
    assert 3_500 <= len(datos.pagos) <= 4_500
    assert len(datos.acuerdos) == TOTAL_ACUERDOS
    assert len(datos.gestiones) == TOTAL_GESTIONES
    assert len(datos.pqrs) == TOTAL_PQRS
    assert len(datos.empleados) == TOTAL_EMPLEADOS
    assert len(datos.vacaciones) == TOTAL_EMPLEADOS
    assert len(datos.nomina) == TOTAL_EMPLEADOS * 12


def test_clienta_al_dia_con_dos_creditos(datos: DatosSinteticos) -> None:
    creditos = [c for c in datos.creditos if c.cliente_id == CLIENTA_AL_DIA.persona_id]
    assert len(creditos) == 2
    assert all(c.estado == "al_dia" for c in creditos)
    cuotas = _cuotas_por_cliente(datos, CLIENTA_AL_DIA.persona_id)
    assert not any(c.estado == "vencida" for c in cuotas)
    assert dias_mora(cuotas, datos.fecha_referencia) == 0


@pytest.mark.parametrize(("personaje_id", "esperado"), [(2, 45), (3, 120)])
def test_clientes_con_mora_exacta(datos: DatosSinteticos, personaje_id: int, esperado: int) -> None:
    cuotas = _cuotas_por_cliente(datos, personaje_id)
    assert dias_mora(cuotas, datos.fecha_referencia) == esperado
    assert all(c.estado == "en_mora" for c in datos.creditos if c.cliente_id == personaje_id)


def test_califica_solo_el_de_45(datos: DatosSinteticos) -> None:
    fecha = datos.fecha_referencia
    mora_45 = dias_mora(_cuotas_por_cliente(datos, CLIENTE_MORA_45.persona_id), fecha)
    mora_120 = dias_mora(_cuotas_por_cliente(datos, CLIENTE_MORA_120.persona_id), fecha)
    assert mora_45 <= DIAS_MORA_MAXIMO_ACUERDO < mora_120


def test_colaboradora_con_12_dias(datos: DatosSinteticos) -> None:
    saldo = {v.empleado_id: v.dias_disponibles for v in datos.vacaciones}
    assert saldo[COLABORADORA_VACACIONES.persona_id] == 12
    empleado = datos.empleados[0]
    assert (empleado.id, empleado.nombre) == (
        COLABORADORA_VACACIONES.persona_id,
        COLABORADORA_VACACIONES.nombre,
    )


def test_vacaciones_coherentes_con_la_antiguedad(datos: DatosSinteticos) -> None:
    """Nadie tiene más días que los causados: 15 hábiles por cada año trabajado."""
    ingresos = {e.id: e.fecha_ingreso for e in datos.empleados}
    assert [v.empleado_id for v in datos.vacaciones] == list(ingresos)
    for vacacion in datos.vacaciones:
        antiguedad = (datos.fecha_referencia - ingresos[vacacion.empleado_id]).days
        assert 0 <= vacacion.dias_disponibles * 365 <= 15 * antiguedad
        assert vacacion.dias_disponibles % Decimal("0.5") == 0


def test_nomina_de_los_ultimos_doce_meses_completos(datos: DatosSinteticos) -> None:
    fin = datos.fecha_referencia.replace(day=1)
    meses = [sumar_meses(fin, -n) for n in range(12, 0, -1)]
    por_empleado: dict[int, list[Nomina]] = {}
    for fila in datos.nomina:
        por_empleado.setdefault(fila.empleado_id, []).append(fila)
    ingresos = {e.id: e.fecha_ingreso for e in datos.empleados}
    assert por_empleado.keys() == ingresos.keys()
    for empleado_id, filas in por_empleado.items():
        assert [f.mes for f in filas] == meses
        assert ingresos[empleado_id] <= meses[0]
        assert all(0 < f.deducciones < f.devengado for f in filas)


def test_estado_del_credito_coherente_con_sus_cuotas(datos: DatosSinteticos) -> None:
    por_credito = _cuotas_por_credito(datos)
    fecha = datos.fecha_referencia
    for credito in datos.creditos:
        cuotas = por_credito[credito.id]
        assert [c.numero for c in cuotas] == list(range(1, credito.plazo_meses + 1))
        assert credito.estado == estado_credito(cuotas)
        for cuota in cuotas:
            if cuota.estado == "vencida":
                assert cuota.vence < fecha
            elif cuota.estado == "pendiente":
                assert cuota.vence >= fecha


def test_cuotas_pagadas_tienen_pagos_que_las_cubren(datos: DatosSinteticos) -> None:
    pagado: Counter[int] = Counter()
    for pago in datos.pagos:
        assert pago.fecha < datos.fecha_referencia
        pagado[pago.credito_id] += int(pago.valor)
    for credito_id, cuotas in _cuotas_por_credito(datos).items():
        assert pagado[credito_id] == sum(int(c.valor) for c in cuotas if c.estado == "pagada")


def test_acuerdos_solo_en_creditos_en_mora_que_califican(datos: DatosSinteticos) -> None:
    por_credito = _cuotas_por_credito(datos)
    estados = {c.id: c.estado for c in datos.creditos}
    for acuerdo in datos.acuerdos:
        assert estados[acuerdo.credito_id] == "en_mora"
        mora = dias_mora(por_credito[acuerdo.credito_id], datos.fecha_referencia)
        assert mora <= DIAS_MORA_MAXIMO_ACUERDO
        assert (acuerdo.aprobado_por is None) == (acuerdo.estado == "pendiente")
    assert len({a.credito_id for a in datos.acuerdos}) == len(datos.acuerdos)


def test_gestiones_por_canal_autorizado_una_por_dia(datos: DatosSinteticos) -> None:
    autorizados = {(c.cliente_id, c.canal) for c in datos.clientes_canales}
    duenos = {c.id: c.cliente_id for c in datos.creditos}
    dias = [(g.credito_id, g.fecha_hora.date()) for g in datos.gestiones]
    assert len(set(dias)) == len(dias)
    for gestion in datos.gestiones:
        assert (duenos[gestion.credito_id], gestion.canal) in autorizados
        assert gestion.fecha_hora.weekday() < 5
        assert not es_festivo(gestion.fecha_hora.date())
        assert 8 <= gestion.fecha_hora.hour <= 18


def test_tasas_y_montos_plausibles(datos: DatosSinteticos) -> None:
    for credito in datos.creditos:
        assert 0 < credito.tasa_ea < 1
        assert credito.tasa_ea == round(credito.tasa_ea, 4)
        assert 500_000 <= credito.monto <= 50_000_000


def test_fecha_referencia_desde_entorno(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    # Sin el `.env` del equipo, que también puede definir la fecha.
    monkeypatch.setattr(config, "RAIZ", tmp_path)
    monkeypatch.setenv("FECHA_REFERENCIA", "2027-01-15")
    assert fecha_referencia_desde_entorno() == date(2027, 1, 15)
    monkeypatch.delenv("FECHA_REFERENCIA")
    assert fecha_referencia_desde_entorno() == hoy()
    (tmp_path / ".env").write_text("FECHA_REFERENCIA=2027-02-01\n", encoding="utf-8")
    assert fecha_referencia_desde_entorno() == date(2027, 2, 1)


@pytest.mark.parametrize(
    "fecha",
    [date(2026, 1, 20), date(2026, 7, 1), date(2026, 11, 20), date(2027, 4, 5), date(2028, 7, 4)],
    ids=str,
)
def test_gestiones_nunca_en_festivo_ni_fin_de_semana(fecha: date) -> None:
    for gestion in generar(fecha).gestiones:
        dia = gestion.fecha_hora.date()
        assert dia.weekday() < 5, dia
        assert not es_festivo(dia), dia
