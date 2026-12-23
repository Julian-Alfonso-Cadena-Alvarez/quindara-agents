"""Enmascarado de datos personales en textos, estructuras y logs."""

from __future__ import annotations

import copy
import io
import logging
import time
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

import pytest

from quindara.privacidad import (
    FiltroPrivacidad,
    configurar_logging,
    enmascarar_estructura,
    enmascarar_texto,
)

# Texto libre --------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("texto", "esperado"),
    [
        ("escribe a ana.perez+x@correo.com.co.", "escribe a [CORREO]."),
        ("GET /x?correo=ana%40correo.com", "GET /x?correo=[CORREO]"),
        ("llama al 3001234567", "llama al [TELEFONO]"),
        ("llama al +57 300 123 4567 hoy", "llama al [TELEFONO] hoy"),
        ("llama al 300-123-4567", "llama al [TELEFONO]"),
        ("llama al 573001234567", "llama al [TELEFONO]"),
        ("oficina (601) 234 5678", "oficina [TELEFONO]"),
        ("tel: 2345678", "tel: [TELEFONO]"),
        ("soy 1020304050.", "soy [DOCUMENTO]."),
        ("soy 1.020.304.050", "soy [DOCUMENTO]"),
        ("soy 43567890, gracias", "soy [DOCUMENTO], gracias"),
        ("CC 43.567.890", "CC [DOCUMENTO]"),
        ("C.C. 765432", "C.C. [DOCUMENTO]"),
        ("cédula de ciudadanía No. 1.020.304.050", "cédula de ciudadanía No. [DOCUMENTO]"),
        ("mi documento es 7654321", "mi documento es [DOCUMENTO]"),
        ("NIT 900.123.456-7", "NIT [DOCUMENTO]"),
        ("pasaporte AB123456", "pasaporte [DOCUMENTO]"),
        ("documento ****4050", "documento [DOCUMENTO]"),
        ("1020304050,3001234567", "[DOCUMENTO],[TELEFONO]"),
        ("cliente_1020304050", "cliente_[DOCUMENTO]"),
        ("nombre=Ana de la Peña saldo=10", "nombre=[NOMBRE] saldo=10"),
        ("Cliente(id=3, nombre='Ana Peña')", "Cliente(id=3, nombre='[NOMBRE]')"),
        ('{"documento": "****4050"}', '{"documento": "[DOCUMENTO]"}'),
        ("Key (nombre)=(Ana Peña) already exists", "Key (nombre)=([NOMBRE]) already exists"),
    ],
)
def test_texto_enmascara(texto: str, esperado: str) -> None:
    assert enmascarar_texto(texto) == esperado
    assert enmascarar_texto(esperado) == esperado  # idempotente


@pytest.mark.parametrize(
    "texto",
    [
        "debe $ 45.000.000 y $1250000",
        "cuota de 1.250.000 pesos",
        "saldo 45000000",
        "saldo pendiente de 45000000",
        "valor_cuota=12345678",
        "{'monto': 45000000, 'tasa_ea': Decimal('0.2450')}",
        "pagó 45000000.00",
        "pagó 45000000 COP",
        "pagó 45.000.000",
        "$ 1.020.304.050",
        "vence 2026-12-21",
        "2026-12-21T10:20:30.123456-05:00",
        "21/12/2026",
        "crédito 1234 con 45 días de mora",
        "acuerdo 98765, 12 cuotas al 24,50 % EA",
        "documento 12 de políticas",
        "documento 2026-12-21",
        "sesión 12345678-1234-1234-1234-123456789012",
        "tardó 0.123456789 s",
        "Ley 2300 de 2023",
        "nombre='x'".replace("nombre", "nombre_agente"),
        "a ti 45000",
    ],
)
def test_texto_conserva_lo_que_no_es_personal(texto: str) -> None:
    assert enmascarar_texto(texto) == texto


@pytest.mark.parametrize(
    ("texto", "esperado"),
    [
        ("desde 127.0.0.1:54321.", "desde [IP]:54321."),
        ("total 10.0.0.1", "total [IP]"),
        ("desde ::1:54321 y [2001:db8::1]:80", "desde [IP]:54321 y [[IP]]:80"),
        ("2001:db8:0:0:0:0:0:1, fe80::1%eth0: x", "[IP], [IP]: x"),
        ("::ffff:10.0.0.1", "[IP]"),
        ("X-Forwarded-For: 10.0.0.1, 10.0.0.2", "X-Forwarded-For: [IP], [IP]"),
        ("devengado=3500000.00, dias=30", "devengado=[NOMINA], dias=30"),
        ('{"deducciones": 280000, "mes": 12}', '{"deducciones": [NOMINA], "mes": 12}'),
        ("{'neto': Decimal('3220000.00')}", "{'neto': Decimal('[NOMINA]')}"),
        ("salario de $ 3.500.000 y saldo 100", "salario de [NOMINA] y saldo 100"),
        ("valor neto 3500000", "valor neto [NOMINA]"),
        ("total devengado 3500000", "total devengado [NOMINA]"),
        ("codigo_acceso=ABC-123&canal=clientes", "codigo_acceso=[SECRETO]&canal=clientes"),
        ('{"token_turnstile": "0.aB\\"c", "x": 1}', '{"token_turnstile": "[SECRETO]", "x": 1}'),
        ('"{\\"api_key\\": \\"abc\\"}"', '"{\\"api_key\\": \\"[SECRETO]\\"}"'),
        ("LLM_API_KEY=\nPOSTGRES_PASSWORD=x,y\n", "LLM_API_KEY=\nPOSTGRES_PASSWORD=[SECRETO]\n"),
        ("Conf(api_key='abc', password=xyz)", "Conf(api_key='[SECRETO]', password=[SECRETO])"),
        ("Authorization: Bearer abc.def\nHost: x", "Authorization: [SECRETO]\nHost: x"),
        ("Cookie: a=b; c=d", "Cookie: [SECRETO]"),
        ("X-Api-Key: abc", "X-Api-Key: [SECRETO]"),
        ("[(b'x-api-key', b'abc')]", "[(b'x-api-key', b'[SECRETO]')]"),
        ("envió Bearer abcdef123456", "envió Bearer [SECRETO]"),
        ("mi código de acceso es QUIN-2026", "mi código de acceso es [SECRETO]"),
        ("api key: abcd", "api key: [SECRETO]"),
        ("clave inválida AIza" + "x" * 35, "clave inválida [SECRETO]"),
        (
            "DATABASE_URL=postgresql://quindara:p@s/s@localhost:5432/quindara",
            "DATABASE_URL=postgresql://quindara:[SECRETO]@localhost:5432/quindara",
        ),
        ("a=1,msg=\"password='abc'\"", "a=1,msg=\"password='[SECRETO]'\""),
    ],
)
def test_texto_oculta_ip_nomina_y_secretos(texto: str, esperado: str) -> None:
    assert enmascarar_texto(texto) == esperado
    assert enmascarar_texto(esperado) == esperado


@pytest.mark.parametrize(
    "texto",
    [
        "versión 1.27.0",
        "10:20:30",
        "tardó 10.25 s",
        "monto=45000000, saldo: 1250000, valor_cuota=850000.50",
        "saldo neto 45000000",
        "total_tokens=12345678 y promptTokenCount: 1200",
        "http://localhost:5173/agentes?canal=clientes",
        "SELECT '[]'::jsonb",
        "código de acceso vencido",
        "salario 30 días",
        "GET /x?token= HTTP/1.1",
    ],
)
def test_texto_conserva_lo_que_no_es_ip_nomina_ni_secreto(texto: str) -> None:
    assert enmascarar_texto(texto) == texto


@pytest.mark.parametrize(
    "fragmento",
    [
        "*", "a", "1", "1 ", "documento ", "x='", "nombre='", 'nombre="', "300 ", "Aa ",
        "1.", "10.0.0.", "a:", "::", "1:", "a://b:", "a://b:c@", "Bearer ", "token=", "token,",
        "password ", "api key", "cookie:", "salario de ", "devengado=", "(a", "(a)=(", "\\", "-",
    ],
)  # fmt: skip
def test_rendimiento_con_entradas_largas(fragmento: str) -> None:
    texto = (fragmento * 48_000)[:48_000]
    inicio = time.perf_counter()
    enmascarar_texto(texto)
    assert time.perf_counter() - inicio < 3  # lo normal es menos de 0,3 s


def test_limites_conocidos() -> None:
    """Lo que hoy NO se detecta; si alguno cambia, hay que actualizar la documentación."""
    for texto in ("Ana Peña llamó", "soy 7654321", "soy 43.567.890"):
        assert enmascarar_texto(texto) == texto


# Estructuras --------------------------------------------------------------------------------


@dataclass
class _Cliente:
    id: int
    nombre: str


def test_estructura_anidada_sin_mutar() -> None:
    entrada: dict[str, object] = {
        "nombre": "Ana Peña",
        "documento": 1020304050,
        "documento_enmascarado": "****4050",
        "clienteNombre": "Ana",
        "Teléfono": "2345678",
        "aprobado_por": "Luis",
        "email": None,
        "contactos": [{"correo": "a@b.co", "celular": ["3001234567"]}, ("soy 1020304050", 7)],
        "cliente": _Cliente(3, "Ana"),
        "monto": 45000000,
        "saldo": "45000000",
        "valor_cuota": Decimal("1250000.50"),
        "vence": date(2026, 12, 21),
        "dias_mora": 45,
        "credito_id": 1234,
        "nombre_herramienta": "consultar_saldo",
        "otro": 1020304050,
        "1020304050": True,
        "3001234567": 1,
        "3009999999": 2,
    }
    original = copy.deepcopy(entrada)

    assert enmascarar_estructura(entrada) == {
        "nombre": "[NOMBRE]",
        "documento": "[DOCUMENTO]",
        "documento_enmascarado": "[DOCUMENTO]",
        "clienteNombre": "[NOMBRE]",
        "Teléfono": "[TELEFONO]",
        "aprobado_por": "[NOMBRE]",
        "email": None,
        "contactos": [{"correo": "[CORREO]", "celular": "[TELEFONO]"}, ("soy [DOCUMENTO]", 7)],
        "cliente": {"id": 3, "nombre": "[NOMBRE]"},
        "monto": 45000000,
        "saldo": "45000000",
        "valor_cuota": Decimal("1250000.50"),
        "vence": date(2026, 12, 21),
        "dias_mora": 45,
        "credito_id": 1234,
        "nombre_herramienta": "consultar_saldo",
        "otro": "[DOCUMENTO]",
        "[DOCUMENTO]": True,
        "[TELEFONO]": 1,
        "[TELEFONO]#2": 2,
    }
    assert entrada == original


def test_estructura_oculta_ip_nomina_y_secretos() -> None:
    entrada: dict[str, object] = {
        "client_ip": "10.0.0.1",
        "x-forwarded-for": ["10.0.0.1"],
        "devengado": Decimal("3500000.00"),
        "deducciones": 280000,
        "salarioBase": 3500000,
        "neto": 3220000.0,
        "saldo_neto": 45000000,
        "codigo_acceso": "ABC",
        "token_turnstile": "t",
        "LLM_API_KEY": "k",
        "POSTGRES_PASSWORD": "p",
        "Authorization": "Bearer x",
        "url": "postgresql://u:p@h/db",
        "headers": [(b"x-api-key", b"abc"), (b"host", b"x")],
        "tokens": 12345678,
        "totalTokenCount": 1200,
    }
    assert enmascarar_estructura(entrada) == {
        "client_ip": "[IP]",
        "x-forwarded-for": "[IP]",
        "devengado": "[NOMINA]",
        "deducciones": "[NOMINA]",
        "salarioBase": "[NOMINA]",
        "neto": "[NOMINA]",
        "saldo_neto": 45000000,
        "codigo_acceso": "[SECRETO]",
        "token_turnstile": "[SECRETO]",
        "LLM_API_KEY": "[SECRETO]",
        "POSTGRES_PASSWORD": "[SECRETO]",
        "Authorization": "[SECRETO]",
        "url": "postgresql://u:[SECRETO]@h/db",
        "headers": [(b"x-api-key", "[SECRETO]"), ("host", "x")],
        "tokens": 12345678,
        "totalTokenCount": 1200,
    }


def test_estructura_con_ciclo() -> None:
    entrada: dict[str, object] = {"id": 1}
    entrada["yo"] = entrada
    assert enmascarar_estructura(entrada) == {"id": 1, "yo": "[CICLO]"}


# Logging ------------------------------------------------------------------------------------


@pytest.fixture
def salida() -> Iterator[io.StringIO]:
    """Logger padre con handler propio, aislado del logger raíz que usa pytest."""
    flujo = io.StringIO()
    handler = logging.StreamHandler(flujo)
    handler.setFormatter(logging.Formatter("%(message)s|%(cliente)s", defaults={"cliente": "-"}))
    padre = logging.getLogger("prueba_privacidad")
    padre.handlers, padre.propagate = [handler], False
    nivel_raiz = logging.getLogger().level
    configurar_logging()
    configurar_logging()
    assert len([f for f in handler.filters if isinstance(f, FiltroPrivacidad)]) == 1
    yield flujo
    padre.handlers, padre.propagate = [], True
    raiz = logging.getLogger()
    raiz.setLevel(nivel_raiz)
    for h in raiz.handlers:
        h.filters = [f for f in h.filters if not isinstance(f, FiltroPrivacidad)]


HIJO = logging.getLogger("prueba_privacidad.hijo")


def test_log_de_logger_hijo_con_argumentos(salida: io.StringIO) -> None:
    HIJO.info("documento %s, correo %s, monto %d", "7654321", "a@b.co", 45000000)
    HIJO.info("cliente %d", 1020304050)
    HIJO.info("args %s", {"nombre": "Ana Peña", "dias_mora": 45})
    HIJO.info("hola %(nombre)s", {"nombre": "Ana Peña"})
    HIJO.info({"nombre": "Ana Peña"})
    assert salida.getvalue().splitlines() == [
        "documento [DOCUMENTO], correo [CORREO], monto 45000000|-",
        "cliente [DOCUMENTO]|-",
        "args {'nombre': '[NOMBRE]', 'dias_mora': 45}|-",
        "hola [NOMBRE]|-",
        "{'nombre': '[NOMBRE]'}|-",
    ]


def test_log_extra(salida: io.StringIO) -> None:
    HIJO.info("ok", extra={"cliente": {"nombre": "Ana Peña", "id": 3}})
    assert salida.getvalue() == "ok|{'nombre': '[NOMBRE]', 'id': 3}\n"


def test_log_excepcion(salida: io.StringIO) -> None:
    try:
        try:
            raise KeyError("a@b.co")
        except KeyError as causa:
            raise ValueError("cédula 1020304050 repetida") from causa
    except ValueError as error:
        HIJO.exception("falló: %s", error, stack_info=True)
    texto = salida.getvalue()
    assert "Traceback" in texto and "ValueError: cédula [DOCUMENTO] repetida" in texto
    assert "1020304050" not in texto and "a@b.co" not in texto


def test_log_con_argumentos_invalidos_no_filtra(
    salida: io.StringIO, capsys: pytest.CaptureFixture[str]
) -> None:
    HIJO.info("dos %s %s", "a@b.co")
    assert salida.getvalue() == "dos %s %s [argumentos de log no válidos]|-\n"
    assert "a@b.co" not in capsys.readouterr().err


def test_log_que_no_se_puede_enmascarar_se_omite(salida: io.StringIO) -> None:
    class Rota:
        def __str__(self) -> str:
            raise RuntimeError("a@b.co")

    HIJO.info("x %s", Rota())
    assert salida.getvalue() == "[registro omitido: no se pudo enmascarar]|-\n"


@pytest.mark.parametrize(
    ("direccion", "ruta", "direccion_limpia", "ruta_limpia"),
    [
        ("127.0.0.1:54321", "/x?correo=a@b.co", "[IP]:54321", "/x?correo=[CORREO]"),
        ("::1:54321", "/x?codigo_acceso=ABC", "[IP]:54321", "/x?codigo_acceso=[SECRETO]"),
        ("10.0.0.1:80", "/x?nombre=Ana", "[IP]:80", "/x?nombre=[NOMBRE]"),
        ("10.0.0.1:80", "/x?token=", "[IP]:80", "/x?token="),
        ("10.0.0.1:80", "/x?nombre=", "[IP]:80", "/x?nombre="),
    ],
)
def test_filtro_con_registro_de_acceso_de_uvicorn(
    direccion: str, ruta: str, direccion_limpia: str, ruta_limpia: str
) -> None:
    """Uvicorn aún no está instalado: se imita su registro, cuyo formatter desempaca 5 args."""
    args = (direccion, "GET", ruta, "1.1", 200)
    registro = logging.makeLogRecord({"msg": '%s - "%s %s HTTP/%s" %d', "args": args})
    copia = FiltroPrivacidad().filter(registro)
    assert copia.args == (direccion_limpia, "GET", ruta_limpia, "1.1", 200)
    assert copia.getMessage() == f'{direccion_limpia} - "GET {ruta_limpia} HTTP/1.1" 200'
    assert registro.args == args


def test_configurar_logging_agrega_handler_si_no_hay(monkeypatch: pytest.MonkeyPatch) -> None:
    raiz = logging.getLogger()
    monkeypatch.setattr(raiz, "handlers", [])
    monkeypatch.setattr(raiz, "level", raiz.level)
    configurar_logging("WARNING")
    assert raiz.level == logging.WARNING
    assert [type(f) for h in raiz.handlers for f in h.filters] == [FiltroPrivacidad]


def test_session_id_es_secreto() -> None:
    """Con el `session_id` basta para usar la sesión."""
    sid = "3f2b8c1e-6a4d-4e7f-9b1a-2c3d4e5f6a7b"
    for texto in (
        f"Sesion(session_id='{sid}')",
        f"X-Session-Id: {sid}",
        f'{{"session_id": "{sid}"}}',
    ):
        assert sid not in enmascarar_texto(texto)
    assert enmascarar_estructura({"session_id": sid}) == {"session_id": "[SECRETO]"}
