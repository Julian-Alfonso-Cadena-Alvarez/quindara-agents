"""Festivos de Colombia 2025–2028 (lista propia del repo).

Ley 51 de 1983 (Ley Emiliani): algunos festivos se trasladan al lunes siguiente; otros dependen de
la Pascua. La lista escrita `FESTIVOS_COLOMBIA` es la fuente; `calcular_festivos` la reproduce por
algoritmo y una prueba verifica que ambas coincidan.
"""

from __future__ import annotations

from datetime import date, timedelta

ANIO_INICIAL = 2025
ANIO_FINAL = 2028

# Fecha, nombre. En 2025, San Pedro y San Pablo y Sagrado Corazón caen el mismo lunes.
FESTIVOS_COLOMBIA: tuple[tuple[date, str], ...] = (
    # 2025 (Pascua: 20 de abril)
    (date(2025, 1, 1), "Año Nuevo"),
    (date(2025, 1, 6), "Reyes Magos"),
    (date(2025, 3, 24), "San José"),
    (date(2025, 4, 17), "Jueves Santo"),
    (date(2025, 4, 18), "Viernes Santo"),
    (date(2025, 5, 1), "Día del Trabajo"),
    (date(2025, 6, 2), "Ascensión del Señor"),
    (date(2025, 6, 23), "Corpus Christi"),
    (date(2025, 6, 30), "Sagrado Corazón"),
    (date(2025, 6, 30), "San Pedro y San Pablo"),
    (date(2025, 7, 20), "Independencia de Colombia"),
    (date(2025, 8, 7), "Batalla de Boyacá"),
    (date(2025, 8, 18), "Asunción de la Virgen"),
    (date(2025, 10, 13), "Día de la Raza"),
    (date(2025, 11, 3), "Todos los Santos"),
    (date(2025, 11, 17), "Independencia de Cartagena"),
    (date(2025, 12, 8), "Inmaculada Concepción"),
    (date(2025, 12, 25), "Navidad"),
    # 2026 (Pascua: 5 de abril)
    (date(2026, 1, 1), "Año Nuevo"),
    (date(2026, 1, 12), "Reyes Magos"),
    (date(2026, 3, 23), "San José"),
    (date(2026, 4, 2), "Jueves Santo"),
    (date(2026, 4, 3), "Viernes Santo"),
    (date(2026, 5, 1), "Día del Trabajo"),
    (date(2026, 5, 18), "Ascensión del Señor"),
    (date(2026, 6, 8), "Corpus Christi"),
    (date(2026, 6, 15), "Sagrado Corazón"),
    (date(2026, 6, 29), "San Pedro y San Pablo"),
    (date(2026, 7, 20), "Independencia de Colombia"),
    (date(2026, 8, 7), "Batalla de Boyacá"),
    (date(2026, 8, 17), "Asunción de la Virgen"),
    (date(2026, 10, 12), "Día de la Raza"),
    (date(2026, 11, 2), "Todos los Santos"),
    (date(2026, 11, 16), "Independencia de Cartagena"),
    (date(2026, 12, 8), "Inmaculada Concepción"),
    (date(2026, 12, 25), "Navidad"),
    # 2027 (Pascua: 28 de marzo)
    (date(2027, 1, 1), "Año Nuevo"),
    (date(2027, 1, 11), "Reyes Magos"),
    (date(2027, 3, 22), "San José"),
    (date(2027, 3, 25), "Jueves Santo"),
    (date(2027, 3, 26), "Viernes Santo"),
    (date(2027, 5, 1), "Día del Trabajo"),
    (date(2027, 5, 10), "Ascensión del Señor"),
    (date(2027, 5, 31), "Corpus Christi"),
    (date(2027, 6, 7), "Sagrado Corazón"),
    (date(2027, 7, 5), "San Pedro y San Pablo"),
    (date(2027, 7, 20), "Independencia de Colombia"),
    (date(2027, 8, 7), "Batalla de Boyacá"),
    (date(2027, 8, 16), "Asunción de la Virgen"),
    (date(2027, 10, 18), "Día de la Raza"),
    (date(2027, 11, 1), "Todos los Santos"),
    (date(2027, 11, 15), "Independencia de Cartagena"),
    (date(2027, 12, 8), "Inmaculada Concepción"),
    (date(2027, 12, 25), "Navidad"),
    # 2028 (Pascua: 16 de abril)
    (date(2028, 1, 1), "Año Nuevo"),
    (date(2028, 1, 10), "Reyes Magos"),
    (date(2028, 3, 20), "San José"),
    (date(2028, 4, 13), "Jueves Santo"),
    (date(2028, 4, 14), "Viernes Santo"),
    (date(2028, 5, 1), "Día del Trabajo"),
    (date(2028, 5, 29), "Ascensión del Señor"),
    (date(2028, 6, 19), "Corpus Christi"),
    (date(2028, 6, 26), "Sagrado Corazón"),
    (date(2028, 7, 3), "San Pedro y San Pablo"),
    (date(2028, 7, 20), "Independencia de Colombia"),
    (date(2028, 8, 7), "Batalla de Boyacá"),
    (date(2028, 8, 21), "Asunción de la Virgen"),
    (date(2028, 10, 16), "Día de la Raza"),
    (date(2028, 11, 6), "Todos los Santos"),
    (date(2028, 11, 13), "Independencia de Cartagena"),
    (date(2028, 12, 8), "Inmaculada Concepción"),
    (date(2028, 12, 25), "Navidad"),
)

_FECHAS: frozenset[date] = frozenset(fecha for fecha, _ in FESTIVOS_COLOMBIA)


class FueraDeRangoFestivos(ValueError):
    """La fecha está fuera de los años con festivos cargados."""


def es_festivo(fecha: date) -> bool:
    """True si la fecha es festivo en Colombia. Falla si el año no está en la lista."""
    if not ANIO_INICIAL <= fecha.year <= ANIO_FINAL:
        raise FueraDeRangoFestivos(
            f"Sin festivos cargados para {fecha.year} (solo {ANIO_INICIAL}–{ANIO_FINAL})"
        )
    return fecha in _FECHAS


# Cálculo por algoritmo (para verificar la lista escrita) -------------------------------------


def domingo_de_pascua(anio: int) -> date:
    """Domingo de Pascua (calendario gregoriano, algoritmo anónimo de Meeus/Jones/Butcher)."""
    a = anio % 19
    b, c = divmod(anio, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    m = (32 + 2 * e + 2 * i - h - k) % 7
    n = (a + 11 * h + 22 * m) // 451
    mes, dia = divmod(h + m - 7 * n + 114, 31)
    return date(anio, mes, dia + 1)


def _al_lunes(fecha: date) -> date:
    return fecha + timedelta(days=(7 - fecha.weekday()) % 7)


def calcular_festivos(anio: int) -> list[tuple[date, str]]:
    """Festivos del año por reglas: fijos, trasladables al lunes y dependientes de la Pascua."""
    pascua = domingo_de_pascua(anio)
    fijos = [
        (date(anio, 1, 1), "Año Nuevo"),
        (date(anio, 5, 1), "Día del Trabajo"),
        (date(anio, 7, 20), "Independencia de Colombia"),
        (date(anio, 8, 7), "Batalla de Boyacá"),
        (date(anio, 12, 8), "Inmaculada Concepción"),
        (date(anio, 12, 25), "Navidad"),
    ]
    trasladables = [
        (_al_lunes(date(anio, 1, 6)), "Reyes Magos"),
        (_al_lunes(date(anio, 3, 19)), "San José"),
        (_al_lunes(date(anio, 6, 29)), "San Pedro y San Pablo"),
        (_al_lunes(date(anio, 8, 15)), "Asunción de la Virgen"),
        (_al_lunes(date(anio, 10, 12)), "Día de la Raza"),
        (_al_lunes(date(anio, 11, 1)), "Todos los Santos"),
        (_al_lunes(date(anio, 11, 11)), "Independencia de Cartagena"),
    ]
    de_pascua = [
        (pascua - timedelta(days=3), "Jueves Santo"),
        (pascua - timedelta(days=2), "Viernes Santo"),
        (_al_lunes(pascua + timedelta(days=39)), "Ascensión del Señor"),
        (_al_lunes(pascua + timedelta(days=60)), "Corpus Christi"),
        (_al_lunes(pascua + timedelta(days=68)), "Sagrado Corazón"),
    ]
    return sorted(fijos + trasladables + de_pascua)
