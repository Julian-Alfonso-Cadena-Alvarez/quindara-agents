"""Qué agente atiende cada petición de `/chat`."""

from __future__ import annotations

from functools import partial
from typing import Annotated

from fastapi import Depends

from quindara.agents.atencion_cliente import agent as atencion_cliente
from quindara.agents.atencion_cliente.citas import leer_citas
from quindara.agents.comun import AgenteChat
from quindara.agents.estado_cuenta import agent as estado_cuenta
from quindara.api.certificados import Conninfo, repositorio_cuenta
from quindara.api.sesion import SesionDePeticion
from quindara.tools.atencion import RepositorioAtencionPostgres
from quindara.tools.cuenta import RepositorioCuenta


def agente_estado_cuenta(
    repositorio: Annotated[RepositorioCuenta, Depends(repositorio_cuenta)],
) -> AgenteChat:
    return AgenteChat(
        estado_cuenta.NOMBRE,
        estado_cuenta.PROMPT,
        partial(estado_cuenta.crear_agente, repositorio=repositorio),
    )


def agente_atencion_cliente(conninfo: Conninfo) -> AgenteChat:
    return AgenteChat(
        atencion_cliente.NOMBRE,
        atencion_cliente.PROMPT,
        partial(atencion_cliente.crear_agente, repositorio=RepositorioAtencionPostgres(conninfo)),
        leer_citas,
    )


def agente_que_atiende(
    abierta: SesionDePeticion,
    estado_de_cuenta: Annotated[AgenteChat, Depends(agente_estado_cuenta)],
) -> AgenteChat | None:
    """Hasta el orquestador (T022), Estado de cuenta atiende a todos los clientes.

    `None`: el canal no tiene agente. Las pruebas y la evaluación la reemplazan para hablar con
    otro.
    """
    return estado_de_cuenta if abierta.sesion.canal == "clientes" else None
