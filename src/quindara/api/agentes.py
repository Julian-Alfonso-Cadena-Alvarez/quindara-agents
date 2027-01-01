"""Agentes que pueden atender cada petición de `/chat`. Entre ellos elige el orquestador."""

from __future__ import annotations

from functools import partial
from typing import Annotated

from fastapi import Depends

from quindara.agents.atencion_cliente import agent as atencion_cliente
from quindara.agents.citas import leer_citas
from quindara.agents.cobranza import agent as cobranza
from quindara.agents.comun import AgenteChat
from quindara.agents.estado_cuenta import agent as estado_cuenta
from quindara.agents.talento_humano import agent as talento_humano
from quindara.api.acceso import Modo
from quindara.api.certificados import Conninfo, repositorio_cuenta
from quindara.api.sesion import SesionDePeticion
from quindara.tools.atencion import RepositorioAtencionPostgres
from quindara.tools.cobranza import RepositorioCobranza, RepositorioCobranzaPostgres
from quindara.tools.cuenta import RepositorioCuenta
from quindara.tools.talento import RepositorioTalento, RepositorioTalentoPostgres


def agente_estado_cuenta(
    repositorio: Annotated[RepositorioCuenta, Depends(repositorio_cuenta)],
) -> AgenteChat:
    return AgenteChat(
        estado_cuenta.NOMBRE,
        "los créditos que ya tiene el cliente, con sus datos: saldo, cuotas, próximo pago, pagos "
        "hechos, días de mora, valor vencido, tasa y certificado de deuda. Los de otra persona no "
        "los ve ningún agente: si los pide, también va aquí, para explicarle que no se "
        "pueden mostrar.",
        estado_cuenta.PROMPT,
        partial(estado_cuenta.crear_agente, repositorio=repositorio),
    )


def agente_atencion_cliente(conninfo: Conninfo) -> AgenteChat:
    return AgenteChat(
        atencion_cliente.NOMBRE,
        "las reglas de Quindara, iguales para todos: productos, tasas, montos, plazos, "
        "requisitos, formas de pago, pago anticipado, descuentos y qué reglas tienen los acuerdos "
        "de pago en general. También qué se cobra por "
        "atrasarse, como intereses de mora o gastos, aunque pregunte si se lo cobran a él. Radica"
        " peticiones, quejas, reclamos y sugerencias, y atiende saludos y agradecimientos.",
        atencion_cliente.PROMPT,
        partial(atencion_cliente.crear_agente, repositorio=RepositorioAtencionPostgres(conninfo)),
        leer_citas,
    )


def repositorio_cobranza(conninfo: Conninfo) -> RepositorioCobranza:
    return RepositorioCobranzaPostgres(conninfo)


def agente_cobranza(
    cuenta: Annotated[RepositorioCuenta, Depends(repositorio_cuenta)],
    acuerdos: Annotated[RepositorioCobranza, Depends(repositorio_cobranza)],
) -> AgenteChat:
    return AgenteChat(
        cobranza.NOMBRE,
        "un acuerdo de pago para lo que este cliente tiene vencido: si puede pedirlo, en cuántas "
        "cuotas y de cuánto le quedaría, hacerlo y en qué va el que ya pidió. También qué opciones "
        "tiene si no puede pagar o está mal de dinero, aunque no nombre el acuerdo.",
        cobranza.PROMPT,
        partial(cobranza.crear_agente, cuenta=cuenta, cobranza=acuerdos),
    )


def repositorio_talento(conninfo: Conninfo) -> RepositorioTalento:
    return RepositorioTalentoPostgres(conninfo)


def agente_talento_humano(conninfo: Conninfo) -> AgenteChat:
    return AgenteChat(
        talento_humano.NOMBRE,
        "todo lo que una persona que trabaja en Quindara pregunta sobre su trabajo: sus días y "
        "solicitudes de vacaciones, su desprendible de nómina, su salario y las reglas internas, "
        "como jornada, permisos, licencias e incapacidades. Los datos de otra persona no los ve "
        "ningún agente: si los pide, también va aquí, para explicarle que no se pueden mostrar. "
        "Atiende saludos y agradecimientos.",
        talento_humano.PROMPT,
        partial(talento_humano.crear_agente, repositorio=repositorio_talento(conninfo)),
        leer_citas,
    )


def agentes_del_canal(
    abierta: SesionDePeticion,
    estado_de_cuenta: Annotated[AgenteChat, Depends(agente_estado_cuenta)],
    atencion_al_cliente: Annotated[AgenteChat, Depends(agente_atencion_cliente)],
    de_cobranza: Annotated[AgenteChat, Depends(agente_cobranza)],
    talento_del_canal: Annotated[AgenteChat, Depends(agente_talento_humano)],
    modo: Modo,
) -> tuple[AgenteChat, ...]:
    """Registro de agentes por canal. De aquí salen el prompt y las opciones del orquestador."""
    if abierta.sesion.canal == "clientes":
        return (estado_de_cuenta, atencion_al_cliente, de_cobranza)
    # Solo en local: el canal interno no está abierto en el chat en vivo público.
    if abierta.sesion.canal == "interno" and modo == "local":
        return (talento_del_canal,)
    return ()


def agente_fijo() -> AgenteChat | None:
    """Agente que atiende sin pasar por el orquestador; `None`: elige el orquestador.

    Solo la reemplazan las pruebas y la evaluación de cada agente.
    """
    return None
