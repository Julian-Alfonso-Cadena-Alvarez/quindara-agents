"""Registro de los contactos de cobranza que inicia Quindara, con la Ley 2300 en código.

No es una herramienta del chat: ese contacto lo inicia el cliente y no cuenta como gestión. La usará
quien contacte a los clientes desde Quindara.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import datetime

from quindara.config import ZONA
from quindara.guardrails.ley_2300 import MotivoRechazo, motivo_de_rechazo
from quindara.tools.cobranza import ContactosDelCliente, RepositorioGestiones

_log = logging.getLogger(__name__)


class GestionRechazada(Exception):
    """La Ley 2300 no permite ese contacto. No quedó registrado."""

    def __init__(self, motivo: MotivoRechazo) -> None:
        super().__init__(motivo)
        self.motivo: MotivoRechazo = motivo


def _ahora() -> datetime:
    return datetime.now(ZONA)


def registrar_gestion(
    repositorio: RepositorioGestiones,
    credito_id: int,
    canal: str,
    resultado: str,
    reloj: Callable[[], datetime] = _ahora,
) -> int:
    """Número de la gestión. `GestionRechazada` si la ley no la permite ahora por ese canal.

    La hora sale del reloj, no de quien llama ni de `FECHA_REFERENCIA`: la ley mira el día real.
    """
    if not resultado.strip():
        raise ValueError("Falta el resultado de la gestión")

    def revisar(contactos: ContactosDelCliente, momento: datetime) -> None:
        motivo = motivo_de_rechazo(canal, momento, contactos.autorizados, contactos.previas)
        if motivo is not None:
            _log.warning("gestion rechazada=%s canal=%s", motivo, canal)
            raise GestionRechazada(motivo)

    return repositorio.registrar_gestion(credito_id, canal, resultado.strip(), reloj, revisar)
