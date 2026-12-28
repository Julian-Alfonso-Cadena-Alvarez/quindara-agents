"""Ficha de una persona de la demo: sus créditos y pagos, con los cálculos que usa el agente.

`record.py` la guarda en el campo `contexto` de cada grabación y `POST /ficha` la da en vivo. Así,
quien mira puede comparar las cifras de la conversación. Los valores van como texto, igual que los
recibe el modelo.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from pydantic import BaseModel

from quindara.agents.estado_cuenta.calculos import (
    EstadoCredito,
    SituacionCredito,
    formato_pesos,
    situacion,
    sumar,
)
from quindara.tools.cuenta import RepositorioCuenta

ULTIMOS_PAGOS = 3


class CuotaFicha(BaseModel):
    numero: int
    vence: date
    valor: str


class CreditoFicha(BaseModel):
    credito_id: int
    producto: str
    estado: EstadoCredito
    monto: str
    tasa: str
    plazo_meses: int
    cuotas_pagadas: int
    cuotas_vencidas: int
    cuotas_por_vencer: int
    saldo: str
    valor_vencido: str
    vencida_desde: date | None
    dias_mora: int
    proxima_cuota: CuotaFicha | None


class PagoFicha(BaseModel):
    credito_id: int
    fecha: date
    valor: str
    canal: str


class Ficha(BaseModel):
    fecha_datos: date
    saldo_total: str
    valor_vencido_total: str
    dias_mora: int  # los del crédito más atrasado
    creditos: list[CreditoFicha]
    ultimos_pagos: list[PagoFicha]


def crear_ficha(repositorio: RepositorioCuenta, cliente_id: int, fecha: date) -> Ficha:
    """Lee la base. `LookupError` si el cliente no tiene créditos."""
    situaciones = [situacion(c, fecha) for c in repositorio.creditos(cliente_id)]
    if not situaciones:
        raise LookupError(f"El cliente {cliente_id} no tiene créditos en la base: `make seed`")

    def total(valores: list[Decimal]) -> str:
        return sumar(valores).texto

    return Ficha(
        fecha_datos=fecha,
        saldo_total=total([s.saldo.valor for s in situaciones]),
        valor_vencido_total=total([s.valor_vencido.valor for s in situaciones]),
        dias_mora=max(s.dias_mora for s in situaciones),
        creditos=[_credito(s) for s in situaciones],
        ultimos_pagos=[
            PagoFicha(
                credito_id=p.credito_id, fecha=p.fecha, valor=formato_pesos(p.valor), canal=p.canal
            )
            for p in repositorio.pagos(cliente_id)[:ULTIMOS_PAGOS]
        ],
    )


def _credito(s: SituacionCredito) -> CreditoFicha:
    proxima = s.proxima_cuota
    return CreditoFicha(
        credito_id=s.credito_id,
        producto=s.producto,
        estado=s.estado,
        monto=s.monto.texto,
        tasa=s.tasa,
        plazo_meses=s.plazo_meses,
        cuotas_pagadas=s.cuotas_pagadas,
        cuotas_vencidas=len(s.vencidas),
        cuotas_por_vencer=s.cuotas_pendientes,
        saldo=s.saldo.texto,
        valor_vencido=s.valor_vencido.texto,
        vencida_desde=s.vencida_desde,
        dias_mora=s.dias_mora,
        proxima_cuota=None
        if proxima is None
        else CuotaFicha(numero=proxima.numero, vence=proxima.vence, valor=proxima.valor.texto),
    )
