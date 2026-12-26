"""Textos a vectores, con el mismo endpoint y la misma clave que el modelo de chat."""

from __future__ import annotations

import re
from collections.abc import Callable, Sequence
from zlib import crc32

from openai import OpenAI

from quindara.config import ConfigLLM, cargar_config_llm
from quindara.guardrails.normalizacion import a_palabras, limpiar
from quindara.llm.compatible import ESPERA, REINTENTOS

DIMENSIONES = 1536  # la de `documentos.embedding`

type Vector = list[float]
type Vectorizador = Callable[[Sequence[str]], list[Vector]]


class RespuestaInvalida(RuntimeError):
    """El proveedor no devolvió un vector del tamaño esperado por cada texto."""


def vectorizar(textos: Sequence[str]) -> list[Vector]:
    """Un vector por texto, con el proveedor configurado. Bloquea: se llama desde un hilo."""
    config = cargar_config_llm()
    if config.proveedor == "falso":
        return [vector_falso(texto) for texto in textos]
    return vectorizar_compatible(config, textos)


def vectorizar_compatible(config: ConfigLLM, textos: Sequence[str]) -> list[Vector]:
    with OpenAI(
        api_key=config.api_key,
        base_url=config.base_url,
        timeout=ESPERA,
        max_retries=REINTENTOS,
    ) as cliente:
        respuesta = cliente.embeddings.create(
            model=config.modelo_embedding,
            input=list(textos),
            dimensions=DIMENSIONES,
            encoding_format="float",
        )
    # Gemini omite `index` en el primero: no envía los campos que valen 0.
    por_posicion = {d.index or 0: d.embedding for d in respuesta.data}
    if len(respuesta.data) != len(textos) or sorted(por_posicion) != list(range(len(textos))):
        raise RespuestaInvalida(
            f"Se pidieron {len(textos)} embeddings y llegaron {len(respuesta.data)}, o repetidos"
        )
    vectores = [por_posicion[i] for i in range(len(textos))]
    if any(len(v) != DIMENSIONES for v in vectores):
        raise RespuestaInvalida(f"El modelo de embeddings no devolvió {DIMENSIONES} dimensiones")
    return vectores


def vector_falso(texto: str) -> Vector:
    """Cuenta las palabras del texto, cada una en una posición fija: se parecen los que comparten
    palabras. Se cortan a cinco letras para juntar "cuota" con "cuotas"."""
    vector = [0.0] * DIMENSIONES
    for palabra in re.findall(r"\w{4,}", a_palabras(limpiar(texto))):
        vector[crc32(palabra[:5].encode()) % DIMENSIONES] += 1
    if not any(vector):
        vector[0] = 1.0  # la distancia coseno no existe para el vector cero
    return vector


def a_pgvector(vector: Vector) -> str:
    """Formato de texto de pgvector, para usarlo con `%s::vector`."""
    return f"[{','.join(map(repr, vector))}]"
