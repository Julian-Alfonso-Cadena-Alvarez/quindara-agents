"""Configuración de la aplicación (se completa en la fase Foundational)."""

from __future__ import annotations

from datetime import date, datetime
from zoneinfo import ZoneInfo

# Zona horaria de Quindara: Postgres, cada conexión y el cálculo de "hoy" usan la misma.
ZONA_HORARIA = "America/Bogota"
ZONA = ZoneInfo(ZONA_HORARIA)


def hoy(ahora: datetime | None = None) -> date:
    """Fecha de hoy en Bogotá. `ahora` (con zona horaria) permite fijar el instante en pruebas."""
    momento = datetime.now(ZONA) if ahora is None else ahora.astimezone(ZONA)
    return momento.date()
