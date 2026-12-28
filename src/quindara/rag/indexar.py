"""Indexa los documentos de cada canal en la tabla `documentos`: lineamientos y reglamento interno.

Uso: `uv run python -m quindara.rag.indexar` (o `make index`). Hay que repetirlo si cambia un
documento o `LLM_EMBEDDING_MODEL`: los vectores de dos modelos no se pueden comparar.
"""

from __future__ import annotations

import sys
from pathlib import Path

import psycopg
from openai import OpenAIError

from quindara.config import ErrorConfiguracion, cargar_config_llm
from quindara.db.conexion import conectar
from quindara.db.migrate import obtener_database_url
from quindara.llm.embeddings import (
    RespuestaInvalida,
    Vectorizador,
    a_pgvector,
    vectorizar,
)
from quindara.rag.documentos import DIRECTORIO_DOCUMENTOS, DocumentoInvalido, leer_carpeta

CANALES = ("clientes", "interno")  # cada uno con su carpeta en `data/docs/`

_INSERTAR = """
INSERT INTO documentos (canal, documento, titulo, seccion, ancla, orden, chunk, embedding)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s::vector)
"""


def indexar(
    conninfo: str,
    directorio: Path | None = None,
    vectorizador: Vectorizador = vectorizar,
    canal: str = "clientes",
) -> int:
    """Reemplaza el índice del canal y devuelve cuántas secciones quedaron.

    Lee y vectoriza antes de tocar la base, y reemplaza en una sola transacción: si algo falla,
    queda el índice anterior.
    """
    secciones = leer_carpeta(directorio or DIRECTORIO_DOCUMENTOS / canal)
    vectores = vectorizador([s.para_vector for s in secciones])
    filas = [
        (canal, s.documento, s.titulo, s.seccion, s.ancla, s.orden, s.texto, a_pgvector(v))
        for s, v in zip(secciones, vectores, strict=True)
    ]
    with conectar(conninfo) as conn, conn.transaction(), conn.cursor() as cur:
        cur.execute("DELETE FROM documentos WHERE canal = %s", (canal,))
        cur.executemany(_INSERTAR, filas)
    return len(filas)


def main() -> int:
    try:
        config = cargar_config_llm()
        conninfo = obtener_database_url()
        cantidades = {canal: indexar(conninfo, canal=canal) for canal in CANALES}
    except psycopg.Error as error:
        print(
            f"No se pudo usar la base ({type(error).__name__}): `make up migrate`", file=sys.stderr
        )
    except OpenAIError as error:  # el mensaje puede repetir lo que se envió al proveedor
        motivo = f"El proveedor no dio los embeddings ({type(error).__name__})"
        print(f"{motivo}; el índice de ese canal no cambió", file=sys.stderr)
    except (ErrorConfiguracion, DocumentoInvalido, RespuestaInvalida, RuntimeError) as error:
        print(error, file=sys.stderr)
    else:
        modelo = "falso" if config.proveedor == "falso" else config.modelo_embedding
        indexadas = ", ".join(f"{canal} {cantidad}" for canal, cantidad in cantidades.items())
        print(f"Secciones indexadas: {indexadas}. Modelo de embeddings: {modelo}")
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
