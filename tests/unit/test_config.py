"""Zona horaria y "hoy" en Bogotá."""

from __future__ import annotations

from datetime import UTC, date, datetime

from quindara.config import ZONA_HORARIA, hoy


def test_zona_horaria() -> None:
    assert ZONA_HORARIA == "America/Bogota"


def test_hoy_en_bogota_cuando_utc_ya_es_el_dia_siguiente() -> None:
    assert hoy(datetime(2026, 12, 22, 0, 30, tzinfo=UTC)) == date(2026, 12, 21)
    assert hoy(datetime(2026, 12, 22, 5, 0, tzinfo=UTC)) == date(2026, 12, 22)


def test_hoy_sin_argumento_es_una_fecha() -> None:
    assert isinstance(hoy(), date)
