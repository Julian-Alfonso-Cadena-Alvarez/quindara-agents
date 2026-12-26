"""Lector estricto de los documentos de `data/docs/<canal>/`.

Formato: archivo `NN-nombre.md`, un título `#` y secciones `##` con texto. Lo que no cumple es un
error con el archivo y el motivo: una sección mal leída terminaría en una respuesta incompleta.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path

from quindara.config import RAIZ

DIRECTORIO_DOCUMENTOS = RAIZ / "data" / "docs"

_NOMBRE = re.compile(r"\d{2}-([a-z0-9]+(?:-[a-z0-9]+)*)")


class DocumentoInvalido(ValueError):
    """El archivo no cumple el formato. El mensaje dice cuál y por qué."""


@dataclass(frozen=True, slots=True)
class Seccion:
    documento: str  # nombre del archivo sin número ni extensión
    titulo: str  # del documento
    seccion: str
    ancla: str  # única dentro del documento, no entre documentos
    orden: int  # desde 1, seguido entre los documentos de la carpeta
    texto: str

    @property
    def para_vector(self) -> str:
        """Con los títulos: el cuerpo solo a veces no dice de qué producto o trámite habla."""
        return f"{self.titulo}\n{self.seccion}\n\n{self.texto}"


def crear_ancla(titulo: str) -> str:
    """`¿Qué se cobra en mora?` pasa a `que-se-cobra-en-mora`."""
    plano = unicodedata.normalize("NFKD", titulo).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", plano).strip("-")


def leer_carpeta(directorio: Path) -> list[Seccion]:
    """Secciones de todos los `.md` de la carpeta, en orden de archivo."""
    secciones: list[Seccion] = []
    for ruta in sorted(directorio.glob("*.md")):
        nuevas = leer_documento(ruta, len(secciones) + 1)
        if any(s.documento == nuevas[0].documento for s in secciones):
            raise DocumentoInvalido(f"{ruta.name}: ya hay otro documento con ese nombre")
        secciones += nuevas
    if not secciones:
        raise DocumentoInvalido(f"{directorio}: no hay documentos .md")
    return secciones


def leer_documento(ruta: Path, primer_orden: int = 1) -> list[Seccion]:
    """Una `Seccion` por cada `##` del archivo. `DocumentoInvalido` si no cumple el formato."""

    def error(motivo: str) -> DocumentoInvalido:
        return DocumentoInvalido(f"{ruta.name}: {motivo}")

    nombre = _NOMBRE.fullmatch(ruta.stem)
    if nombre is None:
        raise error("el nombre debe ser como 01-productos-y-tasas.md")
    encabezado, *bloques = re.split(r"^## ", ruta.read_text(encoding="utf-8"), flags=re.MULTILINE)
    titulo = re.fullmatch(r"\s*# (\S[^\n]*)\s*", encabezado)
    if titulo is None:
        raise error("debe empezar con un solo título `# …`, sin más texto antes del primer `## …`")
    if not bloques:
        raise error("no tiene secciones `## …`")

    secciones: list[Seccion] = []
    for orden, bloque in enumerate(bloques, start=primer_orden):
        seccion, _, texto = (parte.strip() for parte in bloque.partition("\n"))
        ancla = crear_ancla(seccion)
        if not ancla:
            raise error("tiene una sección sin título")
        if not texto:
            raise error(f"la sección «{seccion}» está vacía")
        if re.search(r"^#", texto, re.MULTILINE):
            raise error(f"la sección «{seccion}» tiene otro título; solo se admiten `#` y `##`")
        if any(ancla == previa.ancla for previa in secciones):
            raise error(f"el ancla «{ancla}» está repetida")
        secciones.append(Seccion(nombre[1], titulo[1].strip(), seccion, ancla, orden, texto))
    return secciones
