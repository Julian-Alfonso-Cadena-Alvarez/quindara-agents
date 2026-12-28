"""Secciones consultadas y sus citas, para los agentes que responden con documentos.

El modelo copia la marca corta de cada sección y el código la interpreta.

Se eligió una marca de pocos caracteres (`[S12]`) porque es lo que un modelo pequeño copia sin
errores. Una respuesta en JSON choca con el uso de herramientas en algunos proveedores, una
herramienta para citar cuesta otra llamada al modelo, y copiar documento y ancla invita a
alterarlos. El número es la posición de la sección en el canal, así que no cambia entre búsquedas.
"""

from __future__ import annotations

import logging
import re
from collections.abc import Sequence

from pydantic import BaseModel, ValidationError

from quindara.agents.comun import Fuente
from quindara.tools.politicas import SeccionHallada
from quindara.tools.resumen import ResultadoHerramienta

SECCIONES_POR_BUSQUEDA = 4
MAX_CONSULTA = 500

_log = logging.getLogger(__name__)

_NUMEROS = r"S ?\d{1,3}(?: ?(?:,|;|y|-) ?S? ?\d{1,3})*"
# Entre corchetes o paréntesis; suelta (`según S3`) solo una marca, para no llevarse otra cifra.
_MARCA = re.compile(
    rf"[ \t]*(?:\[ ?{_NUMEROS} ?\]|\( ?{_NUMEROS} ?\)|\bS\d{{1,3}}\b)", re.IGNORECASE
)


class SeccionConsultada(BaseModel):
    marca: str  # con la que el modelo la cita
    documento: str
    titulo: str
    seccion: str
    ancla: str
    texto: str


class ResultadoPoliticas(ResultadoHerramienta):
    secciones: list[SeccionConsultada]


def con_marcas(halladas: Sequence[SeccionHallada]) -> ResultadoPoliticas:
    """Lo que recibe el modelo de una búsqueda."""
    return ResultadoPoliticas(
        resumen=(
            "1 sección encontrada"
            if len(halladas) == 1
            else f"{len(halladas)} secciones encontradas"
        ),
        secciones=[
            SeccionConsultada(
                marca=f"[S{s.orden}]",
                documento=s.documento,
                titulo=s.titulo,
                seccion=s.seccion,
                ancla=s.ancla,
                texto=s.texto,
            )
            for s in halladas
        ],
    )


def leer_citas(texto: str, resultados: Sequence[str]) -> tuple[str, list[Fuente]]:
    """Texto sin marcas y las secciones citadas, sin repetir y en el orden en que aparecen.

    Solo valen las que devolvió la búsqueda en este turno; las demás quedan en el log.
    """
    devueltas: dict[str, Fuente] = {}
    for resultado in resultados:
        try:
            politicas = ResultadoPoliticas.model_validate_json(resultado)
        except ValidationError:  # es de otra herramienta
            continue
        for s in politicas.secciones:
            devueltas[s.marca] = Fuente(s.documento, s.titulo, s.seccion, s.ancla)

    citadas = [f"[S{n}]" for marca in _MARCA.findall(texto) for n in re.findall(r"\d+", marca)]
    if inventadas := sorted(set(citadas) - devueltas.keys()):
        _log.warning("citas_descartadas=%s", " ".join(inventadas))
    fuentes = [devueltas[marca] for marca in dict.fromkeys(citadas) if marca in devueltas]
    return _MARCA.sub("", texto).strip(), fuentes
