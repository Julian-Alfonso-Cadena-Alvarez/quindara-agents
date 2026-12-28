"""Reglas de una solicitud de vacaciones. Son las de `data/docs/interno/01-vacaciones.md`."""

from __future__ import annotations

import re
from datetime import date, timedelta
from decimal import Decimal

from quindara.festivos import ANIO_FINAL, es_festivo
from quindara.tools.talento import Vacaciones

ESTADOS_QUE_OCUPAN_FECHAS = frozenset(["pendiente", "aprobada"])


class SolicitudNoValida(ValueError):
    """No se puede crear. El mensaje se le puede contar a la persona."""


def leer_fecha(texto: str) -> date:
    """`date.fromisoformat` acepta más formatos; aquí solo vale uno."""
    limpio = texto.strip()
    try:
        if re.fullmatch(r"\d{4}-\d\d-\d\d", limpio, re.ASCII):
            return date.fromisoformat(limpio)
    except ValueError:  # 30 de febrero
        pass
    raise SolicitudNoValida("Las fechas deben existir y tener el formato AAAA-MM-DD.")


def contar_dias_habiles(desde: date, hasta: date) -> int:
    """De lunes a viernes sin festivos, con las dos fechas incluidas."""
    dias = (desde + timedelta(days=n) for n in range((hasta - desde).days + 1))
    return sum(dia.weekday() < 5 and not es_festivo(dia) for dia in dias)


def dias_de_la_solicitud(desde: date, hasta: date, hoy: date) -> int:
    """Días hábiles que gasta. `SolicitudNoValida` si las fechas no sirven."""
    if hasta < desde:
        raise SolicitudNoValida("La última fecha es anterior a la primera.")
    if desde <= hoy:
        raise SolicitudNoValida(f"Las fechas deben ser posteriores a hoy, {hoy.isoformat()}.")
    if hasta.year > ANIO_FINAL:  # después no hay festivos cargados
        raise SolicitudNoValida(f"Solo se pueden pedir fechas hasta el año {ANIO_FINAL}.")
    dias = contar_dias_habiles(desde, hasta)
    if dias == 0:
        raise SolicitudNoValida("Entre esas fechas no hay ningún día hábil.")
    return dias


def dias_pendientes(vacaciones: Vacaciones) -> Decimal:
    """Días de las solicitudes que nadie ha aprobado ni rechazado."""
    pendientes = (s.dias for s in vacaciones.solicitudes if s.estado == "pendiente")
    return sum(pendientes, Decimal(0))


def dias_que_puede_pedir(vacaciones: Vacaciones) -> Decimal:
    return max(vacaciones.dias_disponibles - dias_pendientes(vacaciones), Decimal(0))


def validar_solicitud(vacaciones: Vacaciones, desde: date, hasta: date, dias: int) -> None:
    """`SolicitudNoValida` si se cruza con otra o si no alcanzan los días."""
    for otra in vacaciones.solicitudes:
        cruza = otra.desde <= hasta and desde <= otra.hasta
        if cruza and otra.estado in ESTADOS_QUE_OCUPAN_FECHAS:
            raise SolicitudNoValida(f"Ese periodo se cruza con la solicitud {otra.id}.")
    maximo = dias_que_puede_pedir(vacaciones)
    if dias > maximo:
        raise SolicitudNoValida(
            f"Suma {dias} días hábiles y puede pedir hasta {formato_dias(maximo)}."
        )


def formato_dias(dias: Decimal) -> str:
    """`12` o, si hay medio día, `12,5`."""
    return f"{dias:.2f}".rstrip("0").rstrip(".").replace(".", ",")
