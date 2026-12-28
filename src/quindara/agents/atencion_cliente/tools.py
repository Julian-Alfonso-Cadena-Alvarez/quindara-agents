"""Herramientas del agente de Atención al cliente.

El canal y el cliente salen solo de la sesión. Son funciones síncronas a propósito: Agent Framework
las corre en un hilo aparte.
"""

from __future__ import annotations

from threading import Lock
from typing import Annotated

from agent_framework import FunctionInvocationContext, FunctionTool, tool
from pydantic import Field

from quindara.agents.citas import (
    MAX_CONSULTA,
    SECCIONES_POR_BUSQUEDA,
    ResultadoPoliticas,
    con_marcas,
)
from quindara.llm.embeddings import Vectorizador, vectorizar
from quindara.privacidad import enmascarar_texto
from quindara.sesion import sesion_de_cliente
from quindara.tools.atencion import RepositorioAtencion, TipoPqrs
from quindara.tools.resumen import ResultadoHerramienta, a_json

_MIN_DESCRIPCION = 15
_MAX_DESCRIPCION = 1000


class PqrsCreada(ResultadoHerramienta):
    radicado: int
    tipo: TipoPqrs


class PqrsNoCreada(ResultadoHerramienta):
    creada: bool = False
    mensaje: str
    resumen: str = "No se radicó la PQRS"


def crear_herramientas(
    repositorio: RepositorioAtencion, vectorizador: Vectorizador = vectorizar
) -> list[FunctionTool]:
    """Herramientas para **un solo turno**: el tope de una PQRS cuenta desde que se crean."""
    una_a_la_vez = Lock()  # las llamadas en paralelo corren en hilos distintos
    radicados: list[int] = []

    @tool(result_parser=a_json)
    def buscar_politicas(
        ctx: FunctionInvocationContext,
        consulta: Annotated[
            str,
            Field(
                description="La pregunta del cliente casi con sus mismas palabras, en una frase "
                "corta. Conserva los números y detalles que la distinguen y no la cambies por un "
                "tema más general. Si depende de los mensajes anteriores, agrégale el tema."
            ),
        ],
    ) -> ResultadoPoliticas:
        """Busca en los lineamientos de Quindara: productos, montos, tasas, plazos, requisitos,
        pagos, mora, acuerdos de pago y PQRS."""
        canal = sesion_de_cliente(ctx).canal
        [vector] = vectorizador([consulta[:MAX_CONSULTA]])
        return con_marcas(repositorio.buscar(canal, vector, SECCIONES_POR_BUSQUEDA))

    @tool(result_parser=a_json)
    def crear_pqrs(
        ctx: FunctionInvocationContext,
        tipo: Annotated[
            TipoPqrs,
            Field(
                description="peticion: solicitud. queja: inconformidad con la atención. "
                "reclamo: inconformidad con un producto o un cobro. sugerencia: idea para mejorar."
            ),
        ],
        descripcion: Annotated[
            str,
            Field(
                description="El caso con las palabras del cliente, sin agregar nada y sin "
                f"documentos, teléfonos ni correos. Máximo {_MAX_DESCRIPCION} caracteres."
            ),
        ],
    ) -> PqrsCreada | PqrsNoCreada:
        """Radica una PQRS del cliente. Solo si pidió radicarla y ya contó qué pasó."""
        cliente_id = sesion_de_cliente(ctx).persona_id
        # El cliente ya queda identificado por la sesión: sus datos sobran en la descripción.
        texto = enmascarar_texto(descripcion.strip())
        if len(texto) < _MIN_DESCRIPCION:
            return PqrsNoCreada(mensaje="Falta la descripción del caso: pídesela al cliente.")
        if len(texto) > _MAX_DESCRIPCION:
            return PqrsNoCreada(mensaje=f"La descripción pasa de {_MAX_DESCRIPCION} caracteres.")
        with una_a_la_vez:
            if radicados:
                return PqrsNoCreada(
                    mensaje=f"En este turno ya se radicó la número {radicados[0]}; no se creó otra."
                )
            radicado = repositorio.crear_pqrs(cliente_id, tipo, texto)
            radicados.append(radicado)
        return PqrsCreada(
            resumen=f"PQRS radicada con el número {radicado}", radicado=radicado, tipo=tipo
        )

    return [buscar_politicas, crear_pqrs]
