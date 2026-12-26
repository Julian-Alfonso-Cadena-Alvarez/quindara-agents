"""Las pruebas chatean sin código de acceso, salvo las que prueban el acceso."""

from __future__ import annotations

import pytest


@pytest.fixture(autouse=True)
def modo_local(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LIVE_MODE", "local")
    monkeypatch.setenv("DATOS_DEL_DIA", "off")
