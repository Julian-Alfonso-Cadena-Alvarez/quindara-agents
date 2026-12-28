"""Búsqueda en los lineamientos y registro de PQRS."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Protocol

from quindara.db.conexion import conectar
from quindara.llm.embeddings import Vector
from quindara.tools.politicas import SeccionHallada, buscar_secciones

type TipoPqrs = Literal["peticion", "queja", "reclamo", "sugerencia"]


class RepositorioAtencion(Protocol):
    """Métodos síncronos: se llaman desde un hilo, nunca desde el event loop."""

    def buscar(self, canal: str, vector: Vector, limite: int) -> tuple[SeccionHallada, ...]:
        """Las secciones más cercanas del canal, de la más a la menos parecida."""
        ...

    def crear_pqrs(self, cliente_id: int, tipo: TipoPqrs, descripcion: str) -> int:
        """Número de radicado."""
        ...


_CREAR_PQRS = "INSERT INTO pqrs (cliente_id, tipo, descripcion) VALUES (%s, %s, %s) RETURNING id"


@dataclass(frozen=True, slots=True)
class RepositorioAtencionPostgres:
    conninfo: str

    def buscar(self, canal: str, vector: Vector, limite: int) -> tuple[SeccionHallada, ...]:
        return buscar_secciones(self.conninfo, canal, vector, limite)

    def crear_pqrs(self, cliente_id: int, tipo: TipoPqrs, descripcion: str) -> int:
        with conectar(self.conninfo) as conn:
            fila = conn.execute(_CREAR_PQRS, (cliente_id, tipo, descripcion)).fetchone()
        assert fila is not None  # RETURNING de un INSERT siempre trae la fila
        return int(fila[0])
