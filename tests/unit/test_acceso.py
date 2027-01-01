"""Interruptor, límite de fallos y `POST /acceso` sin base."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from quindara import acceso
from quindara.acceso import Restantes, SinAcceso, modo_en_vivo
from quindara.api import acceso as api_acceso
from quindara.api.acceso import MAX_FALLOS, VENTANA_S, LimiteDeFallos, limite_de_fallos
from quindara.api.app import app
from quindara.db.migrate import obtener_database_url

CUERPO = {
    "session_id": "3f0c1f7e-6d0a-4c59-9d8e-1f2a3b4c5d6e",
    "canal": "clientes",
    "persona_id": 1,
    "mensaje": "¿Cuánto debo?",
}


@pytest.fixture
def api(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    limite = LimiteDeFallos()
    monkeypatch.setitem(app.dependency_overrides, obtener_database_url, lambda: "sin-base")
    monkeypatch.setitem(app.dependency_overrides, limite_de_fallos, lambda: limite)
    return TestClient(app)


@pytest.mark.parametrize(
    ("valor", "modo"),
    [("on", "on"), (" OFF ", "off"), ("local", "local"), ("si", "off"), ("", "on")],
)
def test_modo(monkeypatch: pytest.MonkeyPatch, valor: str, modo: str) -> None:
    monkeypatch.setattr(acceso, "leer_entorno", lambda: {"LIVE_MODE": valor} if valor else {})
    assert modo_en_vivo() == modo


def test_apagado(monkeypatch: pytest.MonkeyPatch, api: TestClient) -> None:
    monkeypatch.setenv("LIVE_MODE", "off")
    assert api.get("/health").json() == {"estado": "ok", "modo_en_vivo": "off"}
    entrada = api.post("/acceso", json={"codigo_acceso": "QND"})
    assert (entrada.status_code, entrada.json()) == (403, {"motivo": "apagado"})
    respuesta = api.post("/chat", json=CUERPO)  # sin base: no llegó a abrir la sesión
    assert respuesta.text == 'event: sin_cupo\ndata: {"motivo": "apagado"}\n\n'


def test_muchos_codigos_equivocados(monkeypatch: pytest.MonkeyPatch, api: TestClient) -> None:
    monkeypatch.setenv("LIVE_MODE", "on")
    revisados: list[str] = []

    def revisar(_: str, codigo: str) -> Restantes:
        revisados.append(codigo)
        raise SinAcceso("codigo_invalido")

    monkeypatch.setattr(api_acceso, "revisar_codigo", revisar)
    for _ in range(MAX_FALLOS - 1):
        assert api.post("/acceso", json={"codigo_acceso": "malo"}).status_code == 403
    # `/chat` cuenta en el mismo límite, también sin código.
    assert "codigo_invalido" in api.post("/chat", json=CUERPO).text
    entrada = api.post("/acceso", json={"codigo_acceso": "malo"})
    assert (entrada.status_code, entrada.json()) == (429, {"motivo": "muchos_intentos"})
    assert "muchos_intentos" in api.post("/chat", json=CUERPO).text
    assert len(revisados) == MAX_FALLOS


def test_ficha_interna_sin_codigo(monkeypatch: pytest.MonkeyPatch, api: TestClient) -> None:
    """El canal interno pide el mismo código y cuenta en el mismo límite."""
    monkeypatch.setenv("LIVE_MODE", "on")

    def revisar(*_: str) -> Restantes:
        raise SinAcceso("codigo_invalido")

    monkeypatch.setattr(api_acceso, "revisar_codigo", revisar)
    cuerpo = {"persona_id": 1, "canal": "interno"}
    for _ in range(MAX_FALLOS):
        negada = api.post("/ficha", json=cuerpo)
        assert (negada.status_code, negada.json()) == (403, {"motivo": "codigo_invalido"})
    assert api.post("/ficha", json=cuerpo).status_code == 429


def test_ficha_de_un_canal_desconocido(api: TestClient) -> None:
    assert api.post("/ficha", json={"persona_id": 1, "canal": "otro"}).status_code == 422


def test_el_limite_vence_y_es_por_direccion() -> None:
    ahora = 0.0
    limite = LimiteDeFallos(lambda: ahora)
    for _ in range(MAX_FALLOS):
        limite.anotar("a")
    limite.revisar("b")
    with pytest.raises(SinAcceso):
        limite.revisar("a")
    ahora = VENTANA_S
    limite.revisar("a")


def test_solo_en_render_se_cree_la_cabecera(
    monkeypatch: pytest.MonkeyPatch, api: TestClient
) -> None:
    monkeypatch.setenv("LIVE_MODE", "on")

    def revisar(*_: str) -> Restantes:
        raise SinAcceso("codigo_invalido")

    monkeypatch.setattr(api_acceso, "revisar_codigo", revisar)

    def estados() -> list[int]:
        return [
            api.post(
                "/acceso", json={"codigo_acceso": "x"}, headers={"X-Forwarded-For": f"10.0.0.{i}"}
            ).status_code
            for i in range(MAX_FALLOS + 1)
        ]

    monkeypatch.setenv("RENDER", "true")
    assert set(estados()) == {403}
    monkeypatch.delenv("RENDER")
    assert estados()[-1] == 429


def test_crear_un_codigo_exige_la_base_de_la_demo(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(acceso, "leer_entorno", lambda: {})
    assert acceso.main(["Acme"]) == 1
    assert "DATABASE_URL_DEMO" in capsys.readouterr().err
    with pytest.raises(SystemExit):
        acceso.main([" "])
