"""Festivos de Colombia 2025–2028."""

from __future__ import annotations

from datetime import date

import pytest

from quindara.festivos import (
    ANIO_FINAL,
    ANIO_INICIAL,
    FESTIVOS_COLOMBIA,
    FueraDeRangoFestivos,
    calcular_festivos,
    domingo_de_pascua,
    es_festivo,
)

ANIOS = range(ANIO_INICIAL, ANIO_FINAL + 1)


@pytest.mark.parametrize("anio", ANIOS)
def test_lista_escrita_coincide_con_el_calculo(anio: int) -> None:
    escritos = sorted(f for f in FESTIVOS_COLOMBIA if f[0].year == anio)
    assert escritos == calcular_festivos(anio)
    assert len(escritos) == 18


@pytest.mark.parametrize(
    ("anio", "pascua"),
    [
        (2025, date(2025, 4, 20)),
        (2026, date(2026, 4, 5)),
        (2027, date(2027, 3, 28)),
        (2028, date(2028, 4, 16)),
    ],
)
def test_domingo_de_pascua(anio: int, pascua: date) -> None:
    assert domingo_de_pascua(anio) == pascua


@pytest.mark.parametrize(
    "fecha",
    [
        date(2025, 1, 6),  # Reyes Magos, ya era lunes
        date(2025, 6, 30),  # Sagrado Corazón y San Pedro el mismo día
        date(2025, 11, 17),  # Independencia de Cartagena trasladada
        date(2026, 4, 3),  # Viernes Santo
        date(2026, 7, 20),  # fijo
        date(2026, 11, 2),  # Todos los Santos trasladado
        date(2027, 3, 25),  # Jueves Santo
        date(2027, 7, 5),  # San Pedro y San Pablo trasladado
        date(2027, 10, 18),  # Día de la Raza trasladado
        date(2028, 3, 20),  # San José trasladado
        date(2028, 5, 29),  # Ascensión
        date(2028, 12, 25),  # Navidad
    ],
    ids=str,
)
def test_festivos_conocidos(fecha: date) -> None:
    assert es_festivo(fecha)


@pytest.mark.parametrize("fecha", [date(2026, 1, 6), date(2026, 8, 15), date(2027, 6, 29)], ids=str)
def test_dias_trasladados_no_son_festivo_en_la_fecha_original(fecha: date) -> None:
    assert not es_festivo(fecha)


def test_trasladables_caen_en_lunes() -> None:
    trasladables = {
        "Reyes Magos",
        "San José",
        "San Pedro y San Pablo",
        "Asunción de la Virgen",
        "Día de la Raza",
        "Todos los Santos",
        "Independencia de Cartagena",
        "Ascensión del Señor",
        "Corpus Christi",
        "Sagrado Corazón",
    }
    for fecha, nombre in FESTIVOS_COLOMBIA:
        if nombre in trasladables:
            assert fecha.weekday() == 0, (fecha, nombre)


@pytest.mark.parametrize("fecha", [date(2024, 12, 31), date(2029, 1, 1)], ids=str)
def test_fuera_de_rango_falla(fecha: date) -> None:
    with pytest.raises(FueraDeRangoFestivos):
        es_festivo(fecha)
