"""Herramientas del agente de Cobranza.

El cliente sale solo de la sesión. El modelo escribe `credito_id`, que se busca entre los créditos
de ese cliente, y el número de cuotas. Si se puede hacer un acuerdo y por cuánto, lo decide
`politica`.

`registrar_gestion` no está aquí: registra contactos que inicia Quindara y este chat lo inicia el
cliente (Ley 2300). Está en `gestiones.py`.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import date
from typing import Annotated

from agent_framework import FunctionInvocationContext, FunctionTool, tool
from pydantic import BaseModel, Field

from quindara.agents.cobranza.politica import (
    CUOTAS_MAXIMO,
    CUOTAS_MINIMO,
    EXPLICACION,
    OPCIONES_DE_CUOTAS,
    Impedimento,
    impedimento,
    valor_cuota,
)
from quindara.agents.estado_cuenta.calculos import Dinero, SituacionCredito, dinero, situacion
from quindara.agents.estado_cuenta.tools import CreditoOpcional, NoEncontrado
from quindara.config import ZONA, fecha_referencia_desde_entorno
from quindara.interagent import es_consulta
from quindara.sesion import sesion_de_cliente
from quindara.tools.cobranza import Acuerdo, EstadoAcuerdo, RepositorioCobranza
from quindara.tools.cuenta import RepositorioCuenta
from quindara.tools.resumen import (
    PendienteDeAprobacion,
    ResultadoHerramienta,
    ResultadoPendiente,
    a_json,
)

ESTADOS: dict[EstadoAcuerdo, str] = {
    "pendiente": "Pendiente de aprobación",
    "aprobado": "Aprobado por un asesor",
    "rechazado": "Rechazado por un asesor",
}
_SIMULACION = "Es una simulación: no se ha pedido nada y un asesor tendría que aprobarlo."

CreditoDelCliente = Annotated[int, Field(description="Id de un crédito del cliente.")]


# --- Resultados ---


class AcuerdoConsultado(BaseModel):
    numero: int
    cuotas: int
    valor_cuota: Dinero
    estado: str
    fecha: date


class MoraConsultada(BaseModel):
    """Sin saldo ni cuotas: esos datos son de Estado de cuenta."""

    credito_id: int
    producto: str
    dias_mora: int
    vencida_desde: date | None
    puede_pedir_acuerdo: bool
    motivo: str | None  # por qué no puede
    pasa_a_asesor: bool
    acuerdos: list[AcuerdoConsultado]


class ResultadoMora(ResultadoHerramienta):
    fecha_consulta: date
    creditos: list[MoraConsultada]


class OpcionDeAcuerdo(BaseModel):
    cuotas: int
    valor_cuota: Dinero


class ResultadoSimulacion(ResultadoHerramienta):
    credito_id: int
    producto: str
    valor_vencido: Dinero
    opciones: list[OpcionDeAcuerdo]
    aviso: str = _SIMULACION


class NoAplica(ResultadoHerramienta):
    aplica: bool = False
    motivo: Impedimento
    mensaje: str
    pasa_a_asesor: bool
    resumen: str = "No aplica el acuerdo de pago"


class AcuerdoPropuesto(ResultadoPendiente):
    numero: int
    credito_id: int
    cuotas: int
    valor_cuota: Dinero
    estado: str = ESTADOS["pendiente"]


class SoloInforma(ResultadoHerramienta):
    creado: bool = False
    mensaje: str = "Un acuerdo solo se pide cuando el cliente habla con Cobranza."
    resumen: str = "No se pidió el acuerdo"


# --- Herramientas ---


def crear_herramientas(
    cuenta: RepositorioCuenta,
    cobranza: RepositorioCobranza,
    hoy: Callable[[], date] = fecha_referencia_desde_entorno,
) -> list[FunctionTool]:
    """Herramientas para `Agent(tools=...)`. La sesión llega en `function_invocation_kwargs`."""

    def buscar(
        cliente_id: int, credito_id: int | None, fecha: date
    ) -> list[tuple[SituacionCredito, list[Acuerdo]]]:
        """Créditos del cliente con sus acuerdos; vacío si `credito_id` no es uno de ellos."""
        acuerdos = cobranza.acuerdos(cliente_id)
        return [
            (situacion(c, fecha), [a for a in acuerdos if a.credito_id == c.id])
            for c in cuenta.creditos(cliente_id)
            if credito_id in (None, c.id)
        ]

    def revisar(
        cliente_id: int, credito_id: int, cuotas: int | None
    ) -> SituacionCredito | NoAplica | NoEncontrado:
        """El crédito, si puede tener un acuerdo con esas cuotas."""
        hallados = buscar(cliente_id, credito_id, hoy())
        if not hallados:
            return NoEncontrado()
        [(credito, acuerdos)] = hallados
        motivo = impedimento(credito.dias_mora, _tiene_pendiente(acuerdos))
        if motivo is None and cuotas is not None and cuotas not in OPCIONES_DE_CUOTAS:
            motivo = "cuotas"
        return credito if motivo is None else _no_aplica(motivo)

    @tool(result_parser=a_json)
    def consultar_mora(
        ctx: FunctionInvocationContext, credito_id: CreditoOpcional = None
    ) -> ResultadoMora | NoEncontrado:
        """Días de mora de los créditos del cliente, si puede pedir un acuerdo de pago para cada uno
        y el estado de los acuerdos que ya pidió."""
        fecha = hoy()
        hallados = buscar(sesion_de_cliente(ctx).persona_id, credito_id, fecha)
        if not hallados and credito_id is not None:
            return NoEncontrado()
        creditos = [_mora(credito, acuerdos) for credito, acuerdos in hallados]
        en_mora = sum(c.dias_mora > 0 for c in creditos)
        pueden = sum(c.puede_pedir_acuerdo for c in creditos)
        return ResultadoMora(
            resumen=f"{en_mora} en mora, {pueden} {'puede' if pueden == 1 else 'pueden'} pedir "
            "acuerdo de pago",
            fecha_consulta=fecha,
            creditos=creditos,
        )

    @tool(result_parser=a_json)
    def simular_acuerdo(
        ctx: FunctionInvocationContext,
        credito_id: CreditoDelCliente,
        cuotas: Annotated[
            int | None,
            Field(
                description=f"Número de cuotas, de {CUOTAS_MINIMO} a {CUOTAS_MAXIMO}. Vacío: todas "
                "las opciones."
            ),
        ] = None,
    ) -> ResultadoSimulacion | NoAplica | NoEncontrado:
        """Calcula en cuánto quedaría cada cuota de un acuerdo de pago. No pide ni deja nada."""
        credito = revisar(sesion_de_cliente(ctx).persona_id, credito_id, cuotas)
        if not isinstance(credito, SituacionCredito):
            return credito
        opciones = OPCIONES_DE_CUOTAS if cuotas is None else [cuotas]
        vencido = credito.valor_vencido.valor
        return ResultadoSimulacion(
            resumen="1 opción simulada"
            if len(opciones) == 1
            else f"{len(opciones)} opciones simuladas",
            credito_id=credito.credito_id,
            producto=credito.producto,
            valor_vencido=credito.valor_vencido,
            opciones=[
                OpcionDeAcuerdo(cuotas=n, valor_cuota=dinero(valor_cuota(vencido, n)))
                for n in opciones
            ],
        )

    @tool(result_parser=a_json)
    def proponer_acuerdo(
        ctx: FunctionInvocationContext,
        credito_id: CreditoDelCliente,
        cuotas: Annotated[int, Field(description="El número de cuotas que eligió el cliente.")],
    ) -> AcuerdoPropuesto | NoAplica | NoEncontrado | SoloInforma:
        """Pide un acuerdo de pago, que queda pendiente hasta que un asesor lo apruebe o lo rechace.
        Solo si el cliente pidió hacerlo y dijo en cuántas cuotas."""
        cliente_id = sesion_de_cliente(ctx).persona_id
        if es_consulta(ctx):
            return SoloInforma()
        credito = revisar(cliente_id, credito_id, cuotas)
        if not isinstance(credito, SituacionCredito):
            return credito
        valor = valor_cuota(credito.valor_vencido.valor, cuotas)
        numero = cobranza.proponer(cliente_id, credito_id, cuotas, valor)
        if numero is None:  # otra petición lo creó entre la revisión y ahora
            return _no_aplica("acuerdo_pendiente")
        return AcuerdoPropuesto(
            resumen=f"Acuerdo {numero} pendiente de aprobación",
            pendiente_aprobacion=PendienteDeAprobacion(tipo="acuerdo", id=numero),
            numero=numero,
            credito_id=credito_id,
            cuotas=cuotas,
            valor_cuota=dinero(valor),
        )

    return [consultar_mora, simular_acuerdo, proponer_acuerdo]


def _tiene_pendiente(acuerdos: list[Acuerdo]) -> bool:
    return any(a.estado == "pendiente" for a in acuerdos)


def _no_aplica(motivo: Impedimento) -> NoAplica:
    return NoAplica(
        motivo=motivo, mensaje=EXPLICACION[motivo], pasa_a_asesor=motivo == "mora_mayor"
    )


def _mora(credito: SituacionCredito, acuerdos: list[Acuerdo]) -> MoraConsultada:
    motivo = impedimento(credito.dias_mora, _tiene_pendiente(acuerdos))
    return MoraConsultada(
        credito_id=credito.credito_id,
        producto=credito.producto,
        dias_mora=credito.dias_mora,
        vencida_desde=credito.vencida_desde,
        puede_pedir_acuerdo=motivo is None,
        motivo=None if motivo is None else EXPLICACION[motivo],
        pasa_a_asesor=motivo == "mora_mayor",
        acuerdos=[
            AcuerdoConsultado(
                numero=a.id,
                cuotas=a.cuotas,
                valor_cuota=dinero(a.valor_cuota),
                estado=ESTADOS[a.estado],
                fecha=a.creado_en.astimezone(ZONA).date(),
            )
            for a in acuerdos
        ],
    )
