"""Códigos de acceso y topes de uso del chat en vivo público.

Crear un código: `make codigo empresa="Acme"`. Se muestra una sola vez: la base guarda su SHA-256.
Tiene 60 bits al azar, así que no se puede adivinar probando.
"""

from __future__ import annotations

import argparse
import hashlib
import secrets
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Literal, get_args

import psycopg

from quindara.config import ErrorConfiguracion, hoy, leer_entorno
from quindara.db.conexion import conectar
from quindara.db.migrate import obtener_database_url

MENSAJES_POR_CODIGO = 40
MENSAJES_POR_CONVERSACION = 10
# El cupo gratis del modelo da para unos 160 mensajes al día, a unas 3 llamadas por mensaje.
MENSAJES_POR_DIA = 120

# Sin 0, 1, I ni O, que se confunden al copiar. Son 32: cada letra aporta 5 bits.
_ALFABETO = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
_PREFIJO = "QND"

# `on`: con código. `off`: apagado. `local`: sin código ni topes, para desarrollo y evaluaciones.
ModoEnVivo = Literal["on", "off", "local"]
Motivo = Literal[
    "apagado",
    "codigo_invalido",
    "codigo_vencido",
    "muchos_intentos",
    "tope_codigo",
    "tope_conversacion",
    "tope_diario",
]


class SinAcceso(Exception):
    """No se puede chatear en vivo. El motivo se le puede mostrar a la persona."""

    def __init__(self, motivo: Motivo) -> None:
        super().__init__(motivo)
        self.motivo: Motivo = motivo


@dataclass(frozen=True, slots=True)
class Restantes:
    """Mensajes que quedan después del actual."""

    codigo: int
    conversacion: int


def modo_en_vivo() -> ModoEnVivo:
    """`LIVE_MODE`. Si falta, pide código; si no se reconoce, queda apagado."""
    valor = leer_entorno().get("LIVE_MODE", "on").strip().lower()
    return next((modo for modo in get_args(ModoEnVivo) if modo == valor), "off")


def _huella(codigo: str) -> str:
    """SHA-256 del código sin guiones, espacios ni diferencia de mayúsculas."""
    limpio = "".join(c for c in codigo.upper() if c.isalnum())
    return hashlib.sha256(limpio.encode()).hexdigest()


def crear_codigo(conninfo: str, empresa: str) -> tuple[str, datetime]:
    """Código nuevo y cuándo vence."""
    letras = "".join(secrets.choice(_ALFABETO) for _ in range(12))
    codigo = "-".join([_PREFIJO, letras[:4], letras[4:8], letras[8:]])
    with conectar(conninfo) as conn:
        fila = conn.execute(
            "INSERT INTO codigos_acceso (codigo, empresa) VALUES (%s, %s) RETURNING vence",
            (_huella(codigo), empresa),
        ).fetchone()
    assert fila is not None
    return codigo, fila[0]


_CODIGO = "SELECT vence > now(), mensajes_usados FROM codigos_acceso WHERE codigo = %s"


def _usados(fila: tuple[bool, int] | None) -> int:
    if fila is None:
        raise SinAcceso("codigo_invalido")
    vigente, usados = fila
    if not vigente:
        raise SinAcceso("codigo_vencido")
    if usados >= MENSAJES_POR_CODIGO:
        raise SinAcceso("tope_codigo")
    return usados


def revisar_codigo(conninfo: str, codigo: str) -> Restantes:
    """Lo que queda sin gastar nada. `SinAcceso` si con este código no se puede chatear hoy."""
    with conectar(conninfo) as conn:
        usados = _usados(conn.execute(_CODIGO, (_huella(codigo),)).fetchone())
        dia = conn.execute("SELECT mensajes FROM uso_diario WHERE fecha = %s", (hoy(),)).fetchone()
    if dia is not None and dia[0] >= MENSAJES_POR_DIA:
        raise SinAcceso("tope_diario")
    return Restantes(MENSAJES_POR_CODIGO - usados, MENSAJES_POR_CONVERSACION)


# Con la fila bloqueada o en la misma sentencia: dos mensajes a la vez no pasan un tope.
_SUMAR_CONVERSACION = """
INSERT INTO uso_conversaciones AS u (session_id, codigo, mensajes) VALUES (%s, %s, 1)
ON CONFLICT (session_id) DO UPDATE SET mensajes = u.mensajes + 1
WHERE u.codigo = EXCLUDED.codigo AND u.mensajes < %s
RETURNING mensajes
"""
_SUMAR_DIA = """
INSERT INTO uso_diario AS u (fecha, mensajes) VALUES (%s, 1)
ON CONFLICT (fecha) DO UPDATE SET mensajes = u.mensajes + 1 WHERE u.mensajes < %s
RETURNING mensajes
"""


def gastar_mensaje(conninfo: str, codigo: str, session_id: str) -> Restantes:
    """Cuenta un mensaje en los tres topes, o en ninguno si alguno está agotado."""
    huella = _huella(codigo)
    with conectar(conninfo) as conn, conn.transaction():
        usados = _usados(conn.execute(f"{_CODIGO} FOR UPDATE", (huella,)).fetchone())
        conversacion = conn.execute(
            _SUMAR_CONVERSACION, (session_id, huella, MENSAJES_POR_CONVERSACION)
        ).fetchone()
        if conversacion is None:
            raise SinAcceso("tope_conversacion")
        if conn.execute(_SUMAR_DIA, (hoy(), MENSAJES_POR_DIA)).fetchone() is None:
            raise SinAcceso("tope_diario")
        conn.execute(
            "UPDATE codigos_acceso SET mensajes_usados = mensajes_usados + 1 WHERE codigo = %s",
            (huella,),
        )
    return Restantes(MENSAJES_POR_CODIGO - usados - 1, MENSAJES_POR_CONVERSACION - conversacion[0])


def _base_de_la_demo() -> str:
    url = leer_entorno().get("DATABASE_URL_DEMO")
    if not url:
        raise ErrorConfiguracion(
            "Falta DATABASE_URL_DEMO en .env: la base de la demo pública. "
            "Para un código de la base local, agrega --local."
        )
    return url


def main(argumentos: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Crea un código para el chat en vivo.")
    parser.add_argument("empresa", help="a quién se le entrega")
    parser.add_argument("--local", action="store_true", help="en la base local, para probar")
    args = parser.parse_args(argumentos)
    if not args.empresa.strip():
        parser.error('falta la empresa: make codigo empresa="Acme"')
    try:
        conninfo = obtener_database_url() if args.local else _base_de_la_demo()
        codigo, vence = crear_codigo(conninfo, args.empresa.strip())
    except psycopg.Error as error:  # el mensaje puede traer la dirección de la base
        print(f"No se pudo usar la base ({type(error).__name__}).", file=sys.stderr)
        return 1
    except RuntimeError as error:
        print(error, file=sys.stderr)
        return 1
    print(f"{codigo}\nVence el {vence:%Y-%m-%d}. Mensajes: {MENSAJES_POR_CODIGO}.")
    print("Guárdalo ahora: no se puede volver a ver.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
