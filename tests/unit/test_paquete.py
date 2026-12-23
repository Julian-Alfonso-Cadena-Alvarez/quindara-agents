"""Prueba mínima: el paquete se instala e importa con Python 3.12."""

import sys

import quindara


def test_paquete_importa() -> None:
    assert quindara.__name__ == "quindara"


def test_version_de_python() -> None:
    assert sys.version_info[:2] == (3, 12)
