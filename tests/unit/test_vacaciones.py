"""`GET /vacaciones/{id}` y `POST /vacaciones/{id}/aprobar` sin base."""

from __future__ import annotations

import logging
from collections.abc import Iterator
from dataclasses import replace
from datetime import date
from decimal import Decimal
from typing import Any, Literal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from quindara.api import certificados
from quindara.api.app import app
from quindara.api.certificados import repositorio_talento
from quindara.db.migrate import obtener_database_url
from quindara.sesion import Sesion, SesionRechazada
from quindara.tools.talento import Solicitud, Vacaciones

LAURA = Sesion("interno", 1, str(uuid4()))
OTRA_LAURA = Sesion("interno", 1, str(uuid4()))
ANDRES = Sesion("clientes", 2, str(uuid4()))
_ABIERTAS = {s.session_id: s for s in (LAURA, OTRA_LAURA, ANDRES)}


class TalentoFalso:
    """La solicitud 31, de 5 días, pedida en la conversación de Laura; de 12 días disponibles."""

    def __init__(self) -> None:
        self.guardada = Solicitud(
            31,
            date(2027, 1, 18),
            date(2027, 1, 22),
            Decimal(5),
            "pendiente",
            "Pendiente de aprobación",
        )
        self.quien: str | None = None

    def solicitud(self, sesion: Sesion, solicitud_id: int) -> tuple[Solicitud, Vacaciones]:
        if (sesion, solicitud_id) != (LAURA, self.guardada.id):
            raise LookupError("Esta conversación no pidió esa solicitud")
        aprobados = self.guardada.dias if self.guardada.estado == "aprobada" else Decimal(0)
        return self.guardada, Vacaciones(Decimal(12) - aprobados, (self.guardada,), aprobados)

    def decidir(
        self,
        sesion: Sesion,
        solicitud_id: int,
        estado: Literal["aprobada", "rechazada"],
        quien: str,
    ) -> tuple[Solicitud, Vacaciones] | None:
        solicitud, _ = self.solicitud(sesion, solicitud_id)
        if solicitud.estado != "pendiente":
            return None
        self.guardada, self.quien = replace(solicitud, estado=estado), quien
        return self.solicitud(sesion, solicitud_id)


@pytest.fixture
def talento() -> TalentoFalso:
    return TalentoFalso()


@pytest.fixture
def api(talento: TalentoFalso, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    def buscar(_: str, session_id: str) -> Sesion:
        if session_id not in _ABIERTAS:
            raise SesionRechazada
        return _ABIERTAS[session_id]

    monkeypatch.setattr(certificados, "buscar_sesion", buscar)
    app.dependency_overrides[obtener_database_url] = lambda: "sin-base"
    app.dependency_overrides[repositorio_talento] = lambda: talento
    with TestClient(app) as cliente:
        yield cliente
    app.dependency_overrides.clear()


def _cabecera(sesion: Sesion) -> dict[str, str]:
    return {"X-Session-Id": sesion.session_id}


def _ver(api: TestClient, numero: object = 31, sesion: Sesion = LAURA) -> Any:
    return api.get(f"/vacaciones/{numero}", headers=_cabecera(sesion))


def _decidir(
    api: TestClient, decision: object = "aprobar", numero: object = 31, sesion: Sesion = LAURA
) -> Any:
    cuerpo = {"decision": decision}
    return api.post(f"/vacaciones/{numero}/aprobar", json=cuerpo, headers=_cabecera(sesion))


def test_lo_que_ve_quien_decide(api: TestClient) -> None:
    respuesta = _ver(api)
    assert respuesta.status_code == 200
    assert respuesta.json() == {
        "id": 31,
        "desde": "2027-01-18",
        "hasta": "2027-01-22",
        "dias_habiles": "5",
        "estado": "pendiente",
        "si_se_aprueba": "7",
        "saldo": {"disponibles": "12", "aprobados": "0", "pendientes": "5", "puede_pedir": "7"},
    }


@pytest.mark.parametrize(
    ("decision", "estado", "saldo"),
    [
        ("aprobar", "aprobada", ("7", "5", "0", "7")),
        ("rechazar", "rechazada", ("12", "0", "0", "12")),
    ],
)
def test_decision(
    api: TestClient,
    talento: TalentoFalso,
    decision: str,
    estado: str,
    saldo: tuple[str, ...],
) -> None:
    respuesta = _decidir(api, decision)
    assert respuesta.status_code == 200
    datos = respuesta.json()
    assert (datos["id"], datos["estado"], datos["si_se_aprueba"]) == (31, estado, None)
    claves = ("disponibles", "aprobados", "pendientes", "puede_pedir")
    assert datos["saldo"] == dict(zip(claves, saldo, strict=True))
    assert talento.quien == "Visitante de la demo, como jefe"
    # Una decisión no se cambia.
    otra = "rechazar" if decision == "aprobar" else "aprobar"
    assert _decidir(api, otra).status_code == 409
    assert _ver(api).json() == datos


def test_solo_la_conversacion_que_la_pidio(api: TestClient, talento: TalentoFalso) -> None:
    """Ni otro visitante como la misma persona. No se distingue de una que no existe."""
    no_existe = _decidir(api, numero=999)
    assert no_existe.status_code == 404
    for respuesta in (
        _ver(api, numero=999),
        _ver(api, sesion=OTRA_LAURA),
        _decidir(api, sesion=OTRA_LAURA),
    ):
        assert respuesta.status_code == 404
        assert respuesta.json() == no_existe.json()
    assert talento.guardada.estado == "pendiente"


def test_sin_una_sesion_interna(api: TestClient, talento: TalentoFalso) -> None:
    for sesion in (ANDRES, Sesion("interno", 1, str(uuid4()))):
        assert _decidir(api, sesion=sesion).status_code == 403
        assert _ver(api, sesion=sesion).status_code == 403
    assert api.get("/acuerdos/31", headers=_cabecera(LAURA)).status_code == 403
    assert api.post("/vacaciones/31/aprobar", json={"decision": "aprobar"}).status_code == 422
    assert talento.guardada.estado == "pendiente"


def test_peticiones_invalidas(api: TestClient, talento: TalentoFalso) -> None:
    assert _decidir(api, "aplazar").status_code == 422
    assert _decidir(api, numero="abc").status_code == 422
    mal_escrita = {"X-Session-Id": "no-es-un-id"}
    assert api.get("/vacaciones/31", headers=mal_escrita).status_code == 422
    # Quién aprueba no se escribe en el cuerpo.
    cuerpo = {"decision": "aprobar", "aprobada_por": "Ana"}
    respuesta = api.post("/vacaciones/31/aprobar", json=cuerpo, headers=_cabecera(LAURA))
    assert respuesta.status_code == 422
    assert "Ana" not in respuesta.text
    assert talento.guardada.estado == "pendiente"


def test_el_registro_no_dice_la_sesion(api: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.INFO):
        _decidir(api)
    assert "solicitud=31 estado=aprobada" in caplog.messages
    assert LAURA.session_id not in caplog.text
