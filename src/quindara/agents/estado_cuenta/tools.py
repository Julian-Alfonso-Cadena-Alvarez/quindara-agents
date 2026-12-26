"""Herramientas del agente de Estado de cuenta.

El cliente sale solo de la sesión. Lo único que el modelo puede escribir es `credito_id`, que se
busca entre los créditos de ese cliente.

Son funciones síncronas a propósito: psycopg bloquea y Agent Framework corre las herramientas `def`
en un hilo aparte.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import date
from typing import Annotated

from agent_framework import FunctionInvocationContext, FunctionTool, tool
from pydantic import BaseModel, Field

from quindara.agents.estado_cuenta.calculos import (
    CuotaVencida,
    Dinero,
    EstadoCredito,
    ProximaCuota,
    SituacionCredito,
    dinero,
    situacion,
    sumar,
)
from quindara.config import fecha_referencia_desde_entorno
from quindara.sesion import sesion_de_cliente
from quindara.tools.cuenta import RepositorioCuenta
from quindara.tools.resumen import ResultadoHerramienta, a_json

CreditoOpcional = Annotated[
    int | None, Field(description="Id de un crédito del cliente. Vacío: todos sus créditos.")
]


# --- Resultados ---


class NoEncontrado(ResultadoHerramienta):
    """Igual para un crédito ajeno y uno inexistente: no repite el id ni dice el motivo."""

    encontrado: bool = False
    mensaje: str = "No hay un crédito con ese número entre los del cliente."
    resumen: str = "Crédito no encontrado"


class CreditoConsultado(BaseModel):
    credito_id: int
    producto: str
    estado: EstadoCredito
    monto: Dinero
    tasa: str
    plazo_meses: int
    cuotas_pagadas: int
    cuotas_pendientes: int
    cuotas_vencidas: int
    saldo: Dinero
    valor_vencido: Dinero
    dias_mora: int


class ResultadoCreditos(ResultadoHerramienta):
    fecha_consulta: date
    creditos: list[CreditoConsultado]
    saldo_total: Dinero
    valor_vencido_total: Dinero


class PagoConsultado(BaseModel):
    credito_id: int
    fecha: date
    valor: Dinero
    canal: str


class ResultadoPagos(ResultadoHerramienta):
    pagos: list[PagoConsultado]
    total_pagado: Dinero


class PagoPorCredito(BaseModel):
    credito_id: int
    producto: str
    estado: EstadoCredito
    proxima_cuota: ProximaCuota | None
    cuotas_vencidas: list[CuotaVencida]
    valor_vencido: Dinero
    vencida_desde: date | None
    dias_mora: int


class ResultadoProximoPago(ResultadoHerramienta):
    fecha_consulta: date
    creditos: list[PagoPorCredito]
    total_proximas_cuotas: Dinero
    total_vencido: Dinero


class ResultadoCertificado(ResultadoHerramienta):
    credito_id: int
    producto: str
    ruta: str
    fecha_expedicion: date
    saldo: Dinero


# --- Herramientas ---


def crear_herramientas(
    repositorio: RepositorioCuenta, hoy: Callable[[], date] = fecha_referencia_desde_entorno
) -> list[FunctionTool]:
    """Herramientas para `Agent(tools=...)`. La sesión llega en `function_invocation_kwargs`."""

    def situaciones(
        ctx: FunctionInvocationContext, credito_id: int | None, fecha: date
    ) -> list[SituacionCredito]:
        """Créditos del cliente en sesión; vacío si `credito_id` no es uno de ellos."""
        creditos = repositorio.creditos(sesion_de_cliente(ctx).persona_id)
        return [situacion(c, fecha) for c in creditos if credito_id in (None, c.id)]

    @tool(result_parser=a_json)
    def consultar_creditos(
        ctx: FunctionInvocationContext, credito_id: CreditoOpcional = None
    ) -> ResultadoCreditos | NoEncontrado:
        """Saldo, estado, cuotas y días de mora de los créditos del cliente."""
        fecha = hoy()
        creditos = situaciones(ctx, credito_id, fecha)
        if not creditos and credito_id is not None:
            return NoEncontrado()
        en_mora = sum(c.estado == "en_mora" for c in creditos)
        return ResultadoCreditos(
            resumen=f"{_contar(len(creditos), 'crédito')}, {en_mora} en mora",
            fecha_consulta=fecha,
            creditos=[
                CreditoConsultado(
                    credito_id=c.credito_id,
                    producto=c.producto,
                    estado=c.estado,
                    monto=c.monto,
                    tasa=c.tasa,
                    plazo_meses=c.plazo_meses,
                    cuotas_pagadas=c.cuotas_pagadas,
                    cuotas_pendientes=c.cuotas_pendientes,
                    cuotas_vencidas=len(c.vencidas),
                    saldo=c.saldo,
                    valor_vencido=c.valor_vencido,
                    dias_mora=c.dias_mora,
                )
                for c in creditos
            ],
            saldo_total=sumar(c.saldo.valor for c in creditos),
            valor_vencido_total=sumar(c.valor_vencido.valor for c in creditos),
        )

    @tool(result_parser=a_json)
    def consultar_pagos(
        ctx: FunctionInvocationContext, credito_id: CreditoOpcional = None
    ) -> ResultadoPagos | NoEncontrado:
        """Historial de pagos hechos por el cliente, del más reciente al más antiguo."""
        cliente_id = sesion_de_cliente(ctx).persona_id
        # Se comprueba el crédito, no los pagos: uno propio puede no tener ninguno.
        if credito_id is not None and all(
            c.id != credito_id for c in repositorio.creditos(cliente_id)
        ):
            return NoEncontrado()
        pagos = [p for p in repositorio.pagos(cliente_id) if credito_id in (None, p.credito_id)]
        return ResultadoPagos(
            resumen=f"{_contar(len(pagos), 'pago')} en el historial",
            pagos=[
                PagoConsultado(
                    credito_id=p.credito_id, fecha=p.fecha, valor=dinero(p.valor), canal=p.canal
                )
                for p in pagos
            ],
            total_pagado=sumar(p.valor for p in pagos),
        )

    @tool(result_parser=a_json)
    def proximo_pago(
        ctx: FunctionInvocationContext, credito_id: CreditoOpcional = None
    ) -> ResultadoProximoPago | NoEncontrado:
        """Próxima cuota por vencer de cada crédito y, aparte, lo que ya está vencido."""
        fecha = hoy()
        creditos = situaciones(ctx, credito_id, fecha)
        if not creditos and credito_id is not None:
            return NoEncontrado()
        proximas = [c.proxima_cuota for c in creditos if c.proxima_cuota is not None]
        vencidas = sum(len(c.vencidas) for c in creditos)
        return ResultadoProximoPago(
            resumen=_resumen_de_cuotas(len(proximas), vencidas),
            fecha_consulta=fecha,
            creditos=[
                PagoPorCredito(
                    credito_id=c.credito_id,
                    producto=c.producto,
                    estado=c.estado,
                    proxima_cuota=c.proxima_cuota,
                    cuotas_vencidas=c.vencidas,
                    valor_vencido=c.valor_vencido,
                    vencida_desde=c.vencida_desde,
                    dias_mora=c.dias_mora,
                )
                for c in creditos
            ],
            total_proximas_cuotas=sumar(p.valor.valor for p in proximas),
            total_vencido=sumar(c.valor_vencido.valor for c in creditos),
        )

    @tool(result_parser=a_json)
    def generar_certificado_pdf(
        ctx: FunctionInvocationContext,
        credito_id: Annotated[int, Field(description="Id de un crédito del cliente.")],
    ) -> ResultadoCertificado | NoEncontrado:
        """Certificado de deuda en PDF de un crédito. Devuelve la ruta para descargarlo."""
        fecha = hoy()
        creditos = situaciones(ctx, credito_id, fecha)
        if not creditos:
            return NoEncontrado()
        credito = creditos[0]
        return ResultadoCertificado(
            resumen="Certificado listo para descargar",
            credito_id=credito.credito_id,
            producto=credito.producto,
            ruta=f"/certificados/{credito.credito_id}",
            fecha_expedicion=fecha,
            saldo=credito.saldo,
        )

    return [consultar_creditos, consultar_pagos, proximo_pago, generar_certificado_pdf]


def _resumen_de_cuotas(proximas: int, vencidas: int) -> str:
    """Dice "próxima" porque cuenta una por crédito, no todas las que faltan."""
    return (
        f"{proximas} {'próxima cuota' if proximas == 1 else 'próximas cuotas'}, "
        f"{vencidas} {'vencida' if vencidas == 1 else 'vencidas'}"
    )


def _contar(cantidad: int, nombre: str) -> str:
    return f"{cantidad} {nombre}" if cantidad == 1 else f"{cantidad} {nombre}s"
