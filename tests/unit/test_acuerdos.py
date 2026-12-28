"""`GET /acuerdos/{id}` y `POST /acuerdos/{id}/aprobar` sin base."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from decimal import Decimal
from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from quindara.api import certificados
from quindara.api.app import app
from quindara.sesion import Sesion, SesionRechazada
from tests.unit.conftest import CobranzaFalsa

ANDRES = Sesion("clientes", 2, str(uuid4()))
OTRO_ANDRES = Sesion("clientes", 2, str(uuid4()))
MARIANA = Sesion("clientes", 1, str(uuid4()))
LAURA = Sesion("interno", 1, str(uuid4()))
_ABIERTAS = {s.session_id: s for s in (ANDRES, OTRO_ANDRES, MARIANA, LAURA)}


@pytest.fixture
def api(
    modelos: Callable[..., None], cobranza_falsa: CobranzaFalsa, monkeypatch: pytest.MonkeyPatch
) -> Iterator[TestClient]:
    """Con el acuerdo 21 pendiente, pedido en la conversación de Andrés."""

    def buscar(_: str, session_id: str) -> Sesion:
        if session_id not in _ABIERTAS:
            raise SesionRechazada
        return _ABIERTAS[session_id]

    monkeypatch.setattr(certificados, "buscar_sesion", buscar)
    cobranza_falsa.proponer(ANDRES, 3, 6, Decimal("250000.00"))
    with TestClient(app) as cliente:
        yield cliente


def _cabecera(sesion: Sesion) -> dict[str, str]:
    return {"X-Session-Id": sesion.session_id}


def _decidir(
    api: TestClient, decision: object = "aprobar", numero: object = 21, sesion: Sesion = ANDRES
) -> Any:
    cuerpo = {"decision": decision}
    return api.post(f"/acuerdos/{numero}/aprobar", json=cuerpo, headers=_cabecera(sesion))


def test_lo_que_ve_quien_decide(api: TestClient) -> None:
    respuesta = api.get("/acuerdos/21", headers=_cabecera(ANDRES))
    assert respuesta.status_code == 200
    datos = respuesta.json()
    vencido = datos.pop("valor_vencido")
    assert Decimal(vencido["valor"]) > 0 and vencido["texto"].startswith("$ ")
    assert datos.pop("producto")
    assert datos == {
        "id": 21,
        "credito_id": 3,
        "dias_mora": 45,
        "dias_mora_maximo": 90,
        "cuotas_propuestas": 6,
        "valor_cuota": {"valor": "250000.00", "texto": "$ 250.000"},
        "estado": "pendiente",
    }


@pytest.mark.parametrize(
    ("decision", "estado"), [("aprobar", "aprobado"), ("rechazar", "rechazado")]
)
def test_decision(
    api: TestClient, cobranza_falsa: CobranzaFalsa, decision: str, estado: str
) -> None:
    respuesta = _decidir(api, decision)
    assert respuesta.status_code == 200
    assert (respuesta.json()["id"], respuesta.json()["estado"]) == (21, estado)
    assert cobranza_falsa.guardados[0].estado == estado
    # Una decisión no se cambia.
    assert _decidir(api, "rechazar").status_code == 409
    assert cobranza_falsa.guardados[0].estado == estado


def test_solo_la_conversacion_que_lo_pidio(api: TestClient, cobranza_falsa: CobranzaFalsa) -> None:
    """Ni otro visitante con el mismo cliente. No se distingue de uno que no existe."""
    no_existe = _decidir(api, numero=999)
    assert no_existe.status_code == 404
    for ajena in (OTRO_ANDRES, MARIANA):
        for respuesta in (
            _decidir(api, sesion=ajena),
            api.get("/acuerdos/21", headers=_cabecera(ajena)),
        ):
            assert respuesta.status_code == 404
            assert respuesta.json() == no_existe.json()
    assert cobranza_falsa.guardados[0].estado == "pendiente"


def test_sin_una_sesion_de_cliente(api: TestClient, cobranza_falsa: CobranzaFalsa) -> None:
    for sesion in (LAURA, Sesion("clientes", 2, str(uuid4()))):
        assert _decidir(api, sesion=sesion).status_code == 403
        assert api.get("/acuerdos/21", headers=_cabecera(sesion)).status_code == 403
    assert api.post("/acuerdos/21/aprobar", json={"decision": "aprobar"}).status_code == 422
    assert cobranza_falsa.guardados[0].estado == "pendiente"


def test_peticiones_invalidas(api: TestClient, cobranza_falsa: CobranzaFalsa) -> None:
    assert _decidir(api, "condonar").status_code == 422
    assert _decidir(api, numero="abc").status_code == 422
    # Quién aprueba no se escribe en el cuerpo.
    cuerpo = {"decision": "aprobar", "aprobado_por": "Ana"}
    respuesta = api.post("/acuerdos/21/aprobar", json=cuerpo, headers=_cabecera(ANDRES))
    assert respuesta.status_code == 422
    assert "Ana" not in respuesta.text
    assert cobranza_falsa.guardados[0].estado == "pendiente"
