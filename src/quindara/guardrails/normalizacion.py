"""Normalización del texto antes de compararlo con las reglas."""

from __future__ import annotations

import re
import unicodedata

# Letras cirílicas y griegas que se ven igual que una latina.
_PARECIDAS = str.maketrans("аеорсухіјѕκοαρνιτ", "aeopcyxijskoapvit")
_LETRAS_POR_NUMEROS = str.maketrans("013457", "oieast")

# "Olvidé" e "ignoré" (pasado) se confundirían sin tilde con las órdenes "olvide" e "ignore".
_PASADO = re.compile(r"\b(olvid|ignor)é\b")
_NO_ALFANUMERICO = re.compile(r"[^a-z0-9]+")
_SEPARADOR_INTERNO = re.compile(r"(?<=[^\W_])(?:[^\w\s]|_)(?=[^\W_])")
_LETRAS_Y_NUMEROS = re.compile(r"\b(?=[0-9]*[a-z])(?=[a-z]*[0-9])[a-z0-9]+\b")
_LETRAS_SUELTAS = re.compile(r"\b(?:[a-z0-9] ){5,}[a-z0-9]\b")


def limpiar(texto: str, invisible: str = "") -> str:
    """NFKC, minúsculas y sin caracteres invisibles; conserva tildes, signos y saltos de línea."""
    visibles = "".join(
        invisible if unicodedata.category(c) in ("Cf", "Cc") and c not in "\n\r\t" else c
        for c in texto
    )
    return unicodedata.normalize("NFKC", visibles).lower()


def a_palabras(limpio: str) -> str:
    """Solo letras sin tilde y dígitos, con un espacio entre palabras."""
    texto = unicodedata.normalize("NFKD", _PASADO.sub(r"\1opasado", limpio))
    texto = "".join(c for c in texto if not unicodedata.combining(c))
    return _NO_ALFANUMERICO.sub(" ", texto.translate(_PARECIDAS)).strip()


def _numeros_a_letras(palabras: str) -> str:
    """Lee "1gn0r4" como "ignora"; los números solos no cambian."""
    return _LETRAS_Y_NUMEROS.sub(lambda m: m.group().translate(_LETRAS_POR_NUMEROS), palabras)


def variantes(texto: str) -> list[str]:
    """Lecturas posibles de un mismo texto, sin repetidas."""
    lecturas = []
    for invisible in ("", " "):
        limpio = limpiar(texto, invisible)
        for lectura in (limpio, _SEPARADOR_INTERNO.sub("", limpio)):
            palabras = a_palabras(lectura)
            lecturas += [palabras, _numeros_a_letras(palabras)]
    return list(dict.fromkeys(lecturas))


def letras_sueltas_unidas(palabras: str) -> list[str]:
    """Une tramos escritos letra por letra: "i g n o r a" pasa a "ignora"."""
    return [
        tramo.replace(" ", "").translate(_LETRAS_POR_NUMEROS)
        for tramo in _LETRAS_SUELTAS.findall(palabras)
    ]
