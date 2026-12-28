"""Ley 2300: horario, domingos y festivos, canal autorizado y frecuencia de las gestiones."""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime

import pytest

from generator.listas import RESULTADOS_GESTION
from quindara.agents.cobranza.gestiones import GestionRechazada, registrar_gestion
from quindara.config import ZONA
from quindara.festivos import FueraDeRangoFestivos
from quindara.guardrails.ley_2300 import (
    RESULTADOS_SIN_CONTACTO,
    GestionPrevia,
    motivo_de_rechazo,
)
from quindara.rag.documentos import DIRECTORIO_DOCUMENTOS, leer_carpeta
from quindara.tools.cobranza import ContactosDelCliente

AUTORIZADOS = ("whatsapp", "llamada")


def _en(texto: str) -> datetime:
    return datetime.fromisoformat(texto).replace(tzinfo=ZONA)


def _motivo(momento: str, canal: str = "whatsapp", *previas: GestionPrevia) -> str | None:
    return motivo_de_rechazo(canal, _en(momento), AUTORIZADOS, previas)


def _previa(
    momento: str, canal: str = "whatsapp", resultado: str = "Mensaje entregado"
) -> GestionPrevia:
    return GestionPrevia(canal, _en(momento), resultado)


def test_el_documento_dice_lo_mismo() -> None:
    [texto] = [
        s.texto
        for s in leer_carpeta(DIRECTORIO_DOCUMENTOS / "clientes")
        if s.ancla == "contacto-de-cobranza"
    ]
    assert "lunes a viernes de 7:00 a. m. a 7:00 p. m." in texto
    assert "sábados de 8:00 a. m. a 3:00 p. m." in texto
    assert "No contacta domingos ni festivos" in texto


@pytest.mark.parametrize(
    ("momento", "esperado"),
    [
        # Lunes 14 y viernes 18 de diciembre de 2026
        ("2026-12-14T06:59:59", "fuera_de_horario"),
        ("2026-12-14T07:00:00", None),
        ("2026-12-18T18:59:59", None),
        ("2026-12-18T19:00:00", "fuera_de_horario"),
        # Sábado 19
        ("2026-12-19T07:59:59", "fuera_de_horario"),
        ("2026-12-19T08:00:00", None),
        ("2026-12-19T14:59:59", None),
        ("2026-12-19T15:00:00", "fuera_de_horario"),
        # Domingo 20
        ("2026-12-20T10:00:00", "domingo_o_festivo"),
        # Festivos: martes fijo, lunes trasladado, Viernes Santo y sábado
        ("2026-12-08T10:00:00", "domingo_o_festivo"),
        ("2026-10-12T10:00:00", "domingo_o_festivo"),
        ("2026-04-03T10:00:00", "domingo_o_festivo"),
        ("2027-05-01T10:00:00", "domingo_o_festivo"),
        # Los días de al lado sí se puede
        ("2026-12-07T10:00:00", None),
        ("2026-12-09T10:00:00", None),
    ],
)
def test_horario_y_festivos(momento: str, esperado: str | None) -> None:
    assert _motivo(momento) == esperado


def test_manda_la_hora_de_bogota() -> None:
    """Las 00:30 del sábado en UTC son las 7:30 p. m. del viernes en Bogotá."""
    noche = datetime(2026, 12, 19, 0, 30, tzinfo=UTC)
    assert motivo_de_rechazo("whatsapp", noche, AUTORIZADOS, ()) == "fuera_de_horario"
    # Y las 23:30 UTC del domingo 20 siguen siendo domingo.
    domingo = datetime(2026, 12, 20, 23, 30, tzinfo=UTC)
    assert motivo_de_rechazo("whatsapp", domingo, AUTORIZADOS, ()) == "domingo_o_festivo"


def test_sin_zona_o_sin_festivos_cargados_no_se_permite() -> None:
    with pytest.raises(ValueError, match="zona horaria"):
        motivo_de_rechazo("whatsapp", datetime(2026, 12, 14, 10), AUTORIZADOS, ())
    with pytest.raises(FueraDeRangoFestivos):
        _motivo("2030-01-02T10:00:00")


@pytest.mark.parametrize("canal", ["sms", "email", "WhatsApp", "", "carta"])
def test_canal_no_autorizado(canal: str) -> None:
    assert _motivo("2026-12-14T10:00:00", canal) == "canal_no_autorizado"
    assert motivo_de_rechazo("sms", _en("2026-12-14T10:00:00"), (), ()) == "canal_no_autorizado"


@pytest.mark.parametrize("resultado", RESULTADOS_GESTION)
def test_una_vez_al_dia(resultado: str) -> None:
    """También si no contestó: la constitución pone una gestión al día."""
    previa = _previa("2026-12-15T08:00:00", resultado=resultado)
    assert _motivo("2026-12-15T17:00:00", "whatsapp", previa) == "ya_contactado_hoy"
    assert _motivo("2026-12-16T08:00:00", "whatsapp", previa) is None


def test_un_solo_canal_por_semana_tras_un_contacto() -> None:
    previa = _previa("2026-12-15T08:00:00", "llamada", "Cliente promete pagar esta semana")
    assert _motivo("2026-12-19T10:00:00", "whatsapp", previa) == "otro_canal_esta_semana"
    assert _motivo("2026-12-19T10:00:00", "llamada", previa) is None
    assert _motivo("2026-12-21T10:00:00", "whatsapp", previa) is None  # lunes siguiente


def test_sin_contacto_se_puede_probar_otro_canal() -> None:
    assert set(RESULTADOS_GESTION) >= RESULTADOS_SIN_CONTACTO
    for resultado in RESULTADOS_SIN_CONTACTO:
        previa = _previa("2026-12-15T08:00:00", "llamada", resultado)
        assert _motivo("2026-12-16T10:00:00", "whatsapp", previa) is None
    # Un resultado que no se conoce cuenta como contacto.
    rara = _previa("2026-12-15T08:00:00", "llamada", "Otro")
    assert _motivo("2026-12-16T10:00:00", "whatsapp", rara) == "otro_canal_esta_semana"


class Memoria:
    """Un cliente sin gestiones."""

    def __init__(self) -> None:
        self.guardadas: list[tuple[int, str, str, datetime]] = []

    def registrar_gestion(
        self,
        credito_id: int,
        canal: str,
        resultado: str,
        reloj: Callable[[], datetime],
        revisar: Callable[[ContactosDelCliente, datetime], None],
    ) -> int:
        momento = reloj()
        revisar(ContactosDelCliente(frozenset(AUTORIZADOS), ()), momento)
        self.guardadas.append((credito_id, canal, resultado, momento))
        return len(self.guardadas)


def test_registrar(caplog: pytest.LogCaptureFixture) -> None:
    memoria, bien = Memoria(), _en("2026-12-14T10:00:00")
    assert registrar_gestion(memoria, 3, "whatsapp", " Sin respuesta ", lambda: bien) == 1
    assert memoria.guardadas == [(3, "whatsapp", "Sin respuesta", bien)]
    domingo = _en("2026-12-20T10:00:00")
    with pytest.raises(GestionRechazada) as rechazo:
        registrar_gestion(memoria, 3, "whatsapp", "Sin respuesta", lambda: domingo)
    assert rechazo.value.motivo == "domingo_o_festivo"
    with pytest.raises(ValueError, match="resultado"):
        registrar_gestion(memoria, 3, "whatsapp", "  ", lambda: bien)
    assert len(memoria.guardadas) == 1
    assert "rechazada=domingo_o_festivo" in caplog.text
