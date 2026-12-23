"""Cifras de un crédito a una fecha. Todo sale de sus cuotas y nada de esto se guarda.

Una cuota sin pagar está vencida si su fecha es anterior a hoy. Se mira la fecha y no el estado
guardado, que solo se actualiza al regenerar los datos.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel

from quindara.tools.cuenta import Credito, Cuota

PRODUCTOS = {"consumo": "Crédito de consumo", "libre_inversion": "Crédito de libre inversión"}

type EstadoCredito = Literal["al_dia", "en_mora", "cancelado"]


def _con_separadores(valor: Decimal) -> str:
    """Dos decimales, con punto de miles y coma decimal."""
    return f"{valor:,.2f}".translate(str.maketrans(",.", ".,"))


def formato_pesos(valor: Decimal) -> str:
    """`$ 1.234.567`; los centavos solo aparecen si los hay."""
    return "$ " + _con_separadores(valor).removesuffix(",00")


class Dinero(BaseModel):
    valor: Decimal
    texto: str


def dinero(valor: Decimal) -> Dinero:
    return Dinero(valor=valor, texto=formato_pesos(valor))


def sumar(valores: Iterable[Decimal]) -> Dinero:
    return dinero(sum(valores, Decimal("0.00")))


class CuotaVencida(BaseModel):
    numero: int
    vence: date
    valor: Dinero


class ProximaCuota(CuotaVencida):
    dias_para_vencer: int


class SituacionCredito(BaseModel):
    credito_id: int
    producto: str
    estado: EstadoCredito
    monto: Dinero
    tasa: str
    plazo_meses: int
    cuotas_pagadas: int
    cuotas_pendientes: int  # sin pagar y todavía no vencidas
    saldo: Dinero  # todas las cuotas sin pagar, vencidas o no
    vencidas: list[CuotaVencida]
    valor_vencido: Dinero
    vencida_desde: date | None
    dias_mora: int
    proxima_cuota: ProximaCuota | None


def situacion(credito: Credito, hoy: date) -> SituacionCredito:
    impagas = sorted((c for c in credito.cuotas if not c.pagada), key=lambda c: c.vence)
    vencidas = [c for c in impagas if c.vence < hoy]
    por_vencer = impagas[len(vencidas) :]
    desde = vencidas[0].vence if vencidas else None
    estado: EstadoCredito = "en_mora" if vencidas else "al_dia" if impagas else "cancelado"
    return SituacionCredito(
        credito_id=credito.id,
        producto=PRODUCTOS.get(credito.producto, credito.producto),
        estado=estado,
        monto=dinero(credito.monto),
        tasa=f"{_con_separadores(credito.tasa_ea * 100)} % EA",
        plazo_meses=credito.plazo_meses,
        cuotas_pagadas=len(credito.cuotas) - len(impagas),
        cuotas_pendientes=len(por_vencer),
        saldo=sumar(c.valor for c in impagas),
        vencidas=[
            CuotaVencida(numero=c.numero, vence=c.vence, valor=dinero(c.valor)) for c in vencidas
        ],
        valor_vencido=sumar(c.valor for c in vencidas),
        vencida_desde=desde,
        dias_mora=(hoy - desde).days if desde else 0,
        proxima_cuota=_proxima(por_vencer[0], hoy) if por_vencer else None,
    )


def _proxima(cuota: Cuota, hoy: date) -> ProximaCuota:
    return ProximaCuota(
        numero=cuota.numero,
        vence=cuota.vence,
        valor=dinero(cuota.valor),
        dias_para_vencer=(cuota.vence - hoy).days,
    )
