"""Herramientas del agente de Talento Humano.

La colaboradora sale solo de la sesión: ninguna herramienta recibe de quién son los datos. Son
funciones síncronas a propósito: Agent Framework las corre en un hilo aparte.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import date
from threading import Lock
from typing import Annotated

from agent_framework import FunctionInvocationContext, FunctionTool, tool
from pydantic import BaseModel, Field

from quindara.agents.citas import (
    MAX_CONSULTA,
    SECCIONES_POR_BUSQUEDA,
    ResultadoPoliticas,
    con_marcas,
)
from quindara.agents.estado_cuenta.calculos import Dinero, dinero
from quindara.agents.talento_humano.reglas import (
    SolicitudNoValida,
    dias_de_la_solicitud,
    dias_pendientes,
    dias_que_puede_pedir,
    formato_dias,
    leer_fecha,
    validar_solicitud,
)
from quindara.config import fecha_referencia_desde_entorno
from quindara.llm.embeddings import Vectorizador, vectorizar
from quindara.sesion import sesion_de_empleado
from quindara.tools.resumen import (
    PendienteDeAprobacion,
    ResultadoHerramienta,
    ResultadoPendiente,
    a_json,
)
from quindara.tools.talento import RepositorioTalento

_MAX_SOLICITUDES = 10

# Los argumentos van como texto: no todos los proveedores aceptan `format: date` en el esquema.
_FECHA = "Con el formato AAAA-MM-DD, por ejemplo 2027-02-15."


class SolicitudConsultada(BaseModel):
    numero: int
    desde: date
    hasta: date
    dias_habiles: str
    estado: str


class SaldoVacaciones(ResultadoHerramienta):
    fecha_consulta: date
    dias_disponibles: str
    dias_en_solicitudes_pendientes: str
    dias_que_puede_pedir: str
    solicitudes: list[SolicitudConsultada]


class SolicitudCreada(ResultadoPendiente):
    numero: int
    desde: date
    hasta: date
    dias_habiles: int
    estado: str = "Pendiente de aprobación"


class SolicitudNoCreada(ResultadoHerramienta):
    creada: bool = False
    mensaje: str
    resumen: str = "No se creó la solicitud"


class Desprendible(ResultadoHerramienta):
    mes: str
    devengado: Dinero
    deducciones: Dinero
    neto: Dinero


class DesprendibleNoEncontrado(ResultadoHerramienta):
    encontrado: bool = False
    mensaje: str
    resumen: str = "Desprendible no encontrado"


def crear_herramientas(
    repositorio: RepositorioTalento,
    vectorizador: Vectorizador = vectorizar,
    hoy: Callable[[], date] = fecha_referencia_desde_entorno,
) -> list[FunctionTool]:
    """Herramientas para **un solo turno**: el tope de una solicitud cuenta desde que se crean."""
    una_a_la_vez = Lock()  # las llamadas en paralelo corren en hilos distintos
    creadas: list[int] = []

    @tool(result_parser=a_json)
    def saldo_vacaciones(ctx: FunctionInvocationContext) -> SaldoVacaciones:
        """Días de vacaciones de la persona, sus solicitudes y la fecha de hoy."""
        vacaciones = repositorio.vacaciones(sesion_de_empleado(ctx).persona_id)
        disponibles = formato_dias(vacaciones.dias_disponibles)
        return SaldoVacaciones(
            resumen="1 día disponible" if disponibles == "1" else f"{disponibles} días disponibles",
            fecha_consulta=hoy(),
            dias_disponibles=disponibles,
            dias_en_solicitudes_pendientes=formato_dias(dias_pendientes(vacaciones)),
            dias_que_puede_pedir=formato_dias(dias_que_puede_pedir(vacaciones)),
            solicitudes=[
                SolicitudConsultada(
                    numero=s.id,
                    desde=s.desde,
                    hasta=s.hasta,
                    dias_habiles=formato_dias(s.dias),
                    estado=s.nombre_estado,
                )
                for s in vacaciones.solicitudes[:_MAX_SOLICITUDES]
            ],
        )

    @tool(result_parser=a_json)
    def solicitar_vacaciones(
        ctx: FunctionInvocationContext,
        desde: Annotated[str, Field(description=f"Primer día de vacaciones. {_FECHA}")],
        hasta: Annotated[str, Field(description=f"Último día de vacaciones, incluido. {_FECHA}")],
    ) -> SolicitudCreada | SolicitudNoCreada:
        """Crea una solicitud de vacaciones, que queda pendiente hasta que una persona la revise.
        Solo si la persona pidió crearla y dijo las dos fechas. Calcula los días hábiles."""
        empleado_id = sesion_de_empleado(ctx).persona_id
        with una_a_la_vez:
            if creadas:
                return SolicitudNoCreada(
                    mensaje=f"En este turno ya se creó la solicitud {creadas[0]}; no se creó otra."
                )
            try:
                inicio, fin = leer_fecha(desde), leer_fecha(hasta)
                dias = dias_de_la_solicitud(inicio, fin, hoy())
                numero = repositorio.crear_solicitud(
                    empleado_id,
                    inicio,
                    fin,
                    dias,
                    lambda vacaciones: validar_solicitud(vacaciones, inicio, fin, dias),
                )
            except SolicitudNoValida as error:
                return SolicitudNoCreada(mensaje=str(error))
            creadas.append(numero)
        return SolicitudCreada(
            resumen=f"Solicitud {numero} pendiente de aprobación",
            pendiente_aprobacion=PendienteDeAprobacion(tipo="vacaciones", id=numero),
            numero=numero,
            desde=inicio,
            hasta=fin,
            dias_habiles=dias,
        )

    @tool(result_parser=a_json)
    def desprendible_nomina(
        ctx: FunctionInvocationContext,
        mes: Annotated[
            str | None,
            Field(
                description="Mes con el formato AAAA-MM, por ejemplo 2027-02. Vacío: el más "
                "reciente."
            ),
        ] = None,
    ) -> Desprendible | DesprendibleNoEncontrado:
        """Desprendible de nómina de la persona: devengado, deducciones y neto de un mes."""
        meses = repositorio.nomina(sesion_de_empleado(ctx).persona_id)
        if not meses:
            return DesprendibleNoEncontrado(mensaje="No hay desprendibles.")
        pedido = (mes or "").strip() or f"{meses[0].mes:%Y-%m}"
        fila = next((m for m in meses if f"{m.mes:%Y-%m}" == pedido), None)
        if fila is None:
            return DesprendibleNoEncontrado(
                mensaje=f"Solo hay desprendibles de {meses[-1].mes:%Y-%m} a {meses[0].mes:%Y-%m}."
            )
        return Desprendible(
            resumen=f"Desprendible de {pedido}",
            mes=pedido,
            devengado=dinero(fila.devengado),
            deducciones=dinero(fila.deducciones),
            neto=dinero(fila.devengado - fila.deducciones),
        )

    @tool(result_parser=a_json)
    def buscar_politicas_rrhh(
        ctx: FunctionInvocationContext,
        consulta: Annotated[
            str,
            Field(
                description="La pregunta de la persona casi con sus mismas palabras, en una frase "
                "corta. Si depende de los mensajes anteriores, agrégale el tema."
            ),
        ],
    ) -> ResultadoPoliticas:
        """Busca en el reglamento interno: vacaciones, jornada, permisos, licencias,
        incapacidades y nómina."""
        canal = sesion_de_empleado(ctx).canal
        [vector] = vectorizador([consulta[:MAX_CONSULTA]])
        return con_marcas(repositorio.buscar(canal, vector, SECCIONES_POR_BUSQUEDA))

    return [saldo_vacaciones, solicitar_vacaciones, desprendible_nomina, buscar_politicas_rrhh]
