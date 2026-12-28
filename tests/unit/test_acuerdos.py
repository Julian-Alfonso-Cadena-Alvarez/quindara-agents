"""`POST /acuerdos/{id}/aprobar` sin base."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from decimal import Decimal
from typing import Any

import pytest
from fastapi.testclient import TestClient

from quindara.api.acuerdos import Asesor, asesor_de_peticion
from quindara.api.app import app
from tests.unit.conftest import CobranzaFalsa


@pytest.fixture
def api(modelos: Callable[..., None], cobranza_falsa: CobranzaFalsa) -> Iterator[TestClient]:
    """Con el acuerdo 21 pendiente."""
    cobranza_falsa.proponer(2, 3, 6, Decimal("250000.00"))
    with TestClient(app) as cliente:
        yield cliente


@pytest.fixture
def con_asesor(api: TestClient) -> TestClient:
    app.dependency_overrides[asesor_de_peticion] = lambda: Asesor("Asesora de prueba")
    return api


def _decidir(api: TestClient, decision: object = "aprobar", numero: object = 21) -> Any:
    return api.post(f"/acuerdos/{numero}/aprobar", json={"decision": decision})


def test_nadie_puede_mientras_no_haya_asesores(
    api: TestClient, cobranza_falsa: CobranzaFalsa, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Ni en local, ni diciendo quién es, y sin revelar qué acuerdos existen."""
    for modo in ("on", "off", "local"):
        monkeypatch.setenv("LIVE_MODE", modo)
        existe, no_existe = _decidir(api), _decidir(api, numero=999)
        assert existe.status_code == no_existe.status_code == 403
        assert existe.json() == no_existe.json()
    disfrazado = api.post(
        "/acuerdos/21/aprobar", json={"decision": "aprobar"}, headers={"X-Asesor": "Ana"}
    )
    assert disfrazado.status_code == 403
    assert cobranza_falsa.guardados[0].estado == "pendiente"


@pytest.mark.parametrize(
    ("decision", "estado"), [("aprobar", "aprobado"), ("rechazar", "rechazado")]
)
def test_decision(
    con_asesor: TestClient, cobranza_falsa: CobranzaFalsa, decision: str, estado: str
) -> None:
    respuesta = _decidir(con_asesor, decision)
    assert respuesta.status_code == 200
    assert respuesta.json() == {
        "id": 21,
        "credito_id": 3,
        "cuotas_propuestas": 6,
        "valor_cuota": {"valor": "250000.00", "texto": "$ 250.000"},
        "estado": estado,
    }
    assert cobranza_falsa.guardados[0].estado == estado
    # Una decisión no se cambia.
    assert _decidir(con_asesor, "rechazar").status_code == 409
    assert cobranza_falsa.guardados[0].estado == estado


def test_peticiones_invalidas(con_asesor: TestClient, cobranza_falsa: CobranzaFalsa) -> None:
    assert _decidir(con_asesor, numero=999).status_code == 404
    assert _decidir(con_asesor, "condonar").status_code == 422
    assert _decidir(con_asesor, numero="abc").status_code == 422
    # Quién aprueba no se escribe en el cuerpo.
    cuerpo = {"decision": "aprobar", "aprobado_por": "Ana"}
    respuesta = con_asesor.post("/acuerdos/21/aprobar", json=cuerpo)
    assert respuesta.status_code == 422
    assert "Ana" not in respuesta.text
    assert cobranza_falsa.guardados[0].estado == "pendiente"
