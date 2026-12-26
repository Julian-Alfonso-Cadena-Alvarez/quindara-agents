"""Búsqueda en los lineamientos y registro de PQRS."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Protocol

from quindara.db.conexion import conectar
from quindara.llm.embeddings import Vector, a_pgvector

type TipoPqrs = Literal["peticion", "queja", "reclamo", "sugerencia"]


@dataclass(frozen=True, slots=True)
class SeccionHallada:
    documento: str
    titulo: str
    seccion: str
    ancla: str
    orden: int
    texto: str


class RepositorioAtencion(Protocol):
    """Métodos síncronos: se llaman desde un hilo, nunca desde el event loop."""

    def buscar(self, canal: str, vector: Vector, limite: int) -> tuple[SeccionHallada, ...]:
        """Las secciones más cercanas del canal, de la más a la menos parecida."""
        ...

    def crear_pqrs(self, cliente_id: int, tipo: TipoPqrs, descripcion: str) -> int:
        """Número de radicado."""
        ...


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

_CREAR_PQRS = "INSERT INTO pqrs (cliente_id, tipo, descripcion) VALUES (%s, %s, %s) RETURNING id"


@dataclass(frozen=True, slots=True)
class RepositorioAtencionPostgres:
    conninfo: str

    def buscar(self, canal: str, vector: Vector, limite: int) -> tuple[SeccionHallada, ...]:
        with conectar(self.conninfo) as conn:
            filas = conn.execute(_BUSCAR, (canal, a_pgvector(vector), limite)).fetchall()
        return tuple(SeccionHallada(*fila) for fila in filas)

    def crear_pqrs(self, cliente_id: int, tipo: TipoPqrs, descripcion: str) -> int:
        with conectar(self.conninfo) as conn:
            fila = conn.execute(_CREAR_PQRS, (cliente_id, tipo, descripcion)).fetchone()
        assert fila is not None  # RETURNING de un INSERT siempre trae la fila
        return int(fila[0])
