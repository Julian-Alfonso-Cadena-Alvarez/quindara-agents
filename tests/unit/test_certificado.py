"""Certificado de deuda: PDF y ruta, sin base de datos."""

from __future__ import annotations

import re
import zlib
from collections.abc import Iterator
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from generator.generacion import DatosSinteticos
from quindara.agents.estado_cuenta.calculos import situacion
from quindara.agents.estado_cuenta.certificado import LEYENDA, DatosCertificado, generar_pdf
from quindara.api import certificados
from quindara.config import fecha_referencia_desde_entorno
from quindara.db.migrate import obtener_database_url
from quindara.sesion import Sesion, SesionRechazada, normalizar_session_id
from quindara.tools.cuenta import RepositorioCuenta


def texto_del_pdf(pdf: bytes) -> str:
    """Texto de los flujos de página. Basta para las fuentes estándar que usa el certificado."""
    partes: list[str] = []
    for flujo in re.findall(rb"stream\r?\n(.*?)\r?\nendstream", pdf, re.DOTALL):
        try:
            contenido = zlib.decompress(flujo)
        except zlib.error:
            continue
        for trozo in re.findall(rb"\(((?:\\.|[^\\)])*)\) Tj", contenido, re.DOTALL):
            partes.append(re.sub(rb"\\(.)", rb"\1", trozo, flags=re.DOTALL).decode("cp1252"))
    return " ".join(" ".join(partes).split())


@pytest.mark.parametrize("cliente_id", [1, 2, 3])
def test_pdf_con_las_cifras(
    repositorio: RepositorioCuenta, datos_cuenta: DatosSinteticos, cliente_id: int
) -> None:
    titular = repositorio.titular(cliente_id)
    assert titular is not None
    for credito in repositorio.creditos(cliente_id):
        calculado = situacion(credito, datos_cuenta.fecha_referencia)
        datos = DatosCertificado(titular, calculado, datos_cuenta.fecha_referencia)
        pdf = generar_pdf(datos)
        assert pdf.startswith(b"%PDF-")
        assert pdf.rstrip().endswith(b"%%EOF")
        assert pdf == generar_pdf(datos)

        texto = texto_del_pdf(pdf)
        for esperado in (
            titular.nombre,
            titular.documento_enmascarado,
            calculado.producto,
            calculado.monto.texto,
            calculado.saldo.texto,
            calculado.valor_vencido.texto,
            f"Días de mora {calculado.dias_mora}",
            "21 de diciembre de 2026",
            LEYENDA,
        ):
            assert esperado in texto
    assert LEYENDA == "Documento de demostración con datos sintéticos, sin validez legal"


SESIONES = {
    "00000000-0000-4000-8000-000000000001": ("clientes", 1),
    "00000000-0000-4000-8000-000000000002": ("clientes", 2),
    "00000000-0000-4000-8000-00000000000a": ("interno", 1),
}
CLIENTA, OTRO, INTERNA = SESIONES


@pytest.fixture
def api(
    monkeypatch: pytest.MonkeyPatch, repositorio: RepositorioCuenta, datos_cuenta: DatosSinteticos
) -> Iterator[TestClient]:
    def buscar(_: str, session_id: str) -> Sesion:
        fila = SESIONES.get(normalizar_session_id(session_id))
        if fila is None:
            raise SesionRechazada
        return Sesion(*fila, session_id)

    monkeypatch.setattr(certificados, "buscar_sesion", buscar)
    app = FastAPI()
    app.include_router(certificados.router)
    app.dependency_overrides[obtener_database_url] = lambda: "sin-base"
    app.dependency_overrides[certificados.repositorio_cuenta] = lambda: repositorio
    app.dependency_overrides[fecha_referencia_desde_entorno] = lambda: datos_cuenta.fecha_referencia
    with TestClient(app) as cliente:
        yield cliente


def test_descarga_propia(api: TestClient, repositorio: RepositorioCuenta) -> None:
    respuesta = api.get("/certificados/2", headers={"X-Session-Id": CLIENTA.upper()})
    assert respuesta.status_code == 200
    assert respuesta.headers["content-type"] == "application/pdf"
    assert respuesta.headers["cache-control"] == "no-store"
    assert "certificado-deuda-2.pdf" in respuesta.headers["content-disposition"]
    titular = repositorio.titular(1)
    assert titular is not None
    assert titular.nombre in texto_del_pdf(respuesta.content)


def test_ajeno_igual_que_inexistente(api: TestClient) -> None:
    ajeno, inexistente, enorme = (
        api.get(f"/certificados/{i}", headers={"X-Session-Id": OTRO}) for i in (1, 999_999, 10**30)
    )
    assert ajeno.status_code == inexistente.status_code == enorme.status_code == 404
    assert ajeno.json() == inexistente.json() == enorme.json()


def test_sesion_desconocida_o_interna(api: TestClient) -> None:
    desconocida = api.get("/certificados/1", headers={"X-Session-Id": str(uuid4())})
    interna = api.get("/certificados/1", headers={"X-Session-Id": INTERNA})
    assert desconocida.status_code == interna.status_code == 403
    assert desconocida.json() == interna.json() == {"detail": "Sesión no permitida"}


def test_la_sesion_no_va_en_la_url(api: TestClient) -> None:
    assert api.get(f"/certificados/1?X-Session-Id={CLIENTA}").status_code == 422
    assert api.get(f"/certificados/1?session_id={CLIENTA}").status_code == 422
    assert api.get("/certificados/1", headers={"X-Session-Id": "abc"}).status_code == 422
