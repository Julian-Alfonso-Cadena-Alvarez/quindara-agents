"""Búsqueda en los documentos de un canal. La comparten los agentes que responden con citas."""

from __future__ import annotations

from dataclasses import dataclass

from quindara.db.conexion import conectar
from quindara.llm.embeddings import Vector, a_pgvector


@dataclass(frozen=True, slots=True)
class SeccionHallada:
    documento: str
    titulo: str
    seccion: str
    ancla: str
    orden: int
    texto: str


# Búsqueda exacta. Con HNSW, Postgres filtra el canal después de traer los vecinos y puede devolver
# menos de los pedidos; MATERIALIZED obliga a filtrar primero y ordenar todas las filas del canal.
_BUSCAR = """
WITH del_canal AS MATERIALIZED (
    SELECT documento, titulo, seccion, ancla, orden, chunk, embedding
    FROM documentos WHERE canal = %s
)
SELECT documento, titulo, seccion, ancla, orden, chunk
FROM del_canal
ORDER BY embedding <=> %s::vector, orden
LIMIT %s
"""


def buscar_secciones(
    conninfo: str, canal: str, vector: Vector, limite: int
) -> tuple[SeccionHallada, ...]:
    """Las secciones más cercanas del canal, de la más a la menos parecida."""
    with conectar(conninfo) as conn:
        filas = conn.execute(_BUSCAR, (canal, a_pgvector(vector), limite)).fetchall()
    return tuple(SeccionHallada(*fila) for fila in filas)
