"""Cuenta de los clientes sin Postgres (los datos del generador puro) y `/chat` con modelo falso."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from dataclasses import replace
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

import pytest

from generator.generacion import DatosSinteticos, generar
from quindara.api import chat as modulo_chat
from quindara.api import sesion as api_sesion
from quindara.api.agentes import agente_estado_cuenta, agente_fijo, repositorio_cobranza
from quindara.api.app import app
from quindara.api.certificados import repositorio_cuenta
from quindara.api.chat import fabrica_de_cliente
from quindara.config import ZONA
from quindara.db.migrate import obtener_database_url
from quindara.llm import ClienteChat, ModeloFalso
from quindara.sesion import Sesion
from quindara.tools.cobranza import Acuerdo
from quindara.tools.cuenta import Credito, Cuota, Pago, RepositorioCuenta, Titular


class RepositorioFalso:
    def __init__(self, datos: DatosSinteticos) -> None:
        self._datos = datos

    def titular(self, cliente_id: int) -> Titular | None:
        filas = (c for c in self._datos.clientes if c.id == cliente_id)
        return next((Titular(c.nombre, c.documento_enmascarado) for c in filas), None)

    def creditos(self, cliente_id: int) -> tuple[Credito, ...]:
        return tuple(
            Credito(
                c.id,
                c.producto,
                c.monto,
                c.tasa_ea,
                c.plazo_meses,
                tuple(
                    Cuota(q.numero, q.vence, q.valor, q.estado == "pagada")
                    for q in self._datos.cuotas
                    if q.credito_id == c.id
                ),
            )
            for c in self._datos.creditos
            if c.cliente_id == cliente_id
        )

    def pagos(self, cliente_id: int) -> tuple[Pago, ...]:
        propios = {c.id for c in self._datos.creditos if c.cliente_id == cliente_id}
        filas = [p for p in self._datos.pagos if p.credito_id in propios]
        filas.sort(key=lambda p: (p.fecha, p.id), reverse=True)
        return tuple(Pago(p.credito_id, p.fecha, p.valor, p.canal) for p in filas)


class CobranzaFalsa:
    """Acuerdos en memoria: uno pendiente o aprobado por crédito en cada conversación."""

    def __init__(self, cuenta: RepositorioCuenta) -> None:
        self._cuenta = cuenta
        self.guardados: list[Acuerdo] = []
        self._de: dict[int, str] = {}  # la conversación de cada acuerdo

    def _propios(self, cliente_id: int) -> set[int]:
        return {c.id for c in self._cuenta.creditos(cliente_id)}

    def acuerdos(self, sesion: Sesion) -> tuple[Acuerdo, ...]:
        return tuple(a for a in reversed(self.guardados) if self._es_de(sesion, a))

    def _es_de(self, sesion: Sesion, acuerdo: Acuerdo) -> bool:
        return self._de[acuerdo.id] == sesion.session_id and acuerdo.credito_id in self._propios(
            sesion.persona_id
        )

    def proponer(
        self, sesion: Sesion, credito_id: int, cuotas: int, valor_cuota: Decimal
    ) -> int | None:
        ocupados = {a.credito_id for a in self.acuerdos(sesion) if a.estado != "rechazado"}
        if credito_id in ocupados or credito_id not in self._propios(sesion.persona_id):
            return None
        numero = 21 + len(self.guardados)
        creado = datetime(2026, 12, 21, 10, tzinfo=ZONA)
        nuevo = Acuerdo(numero, credito_id, cuotas, valor_cuota, "pendiente", creado)
        self.guardados.append(nuevo)
        self._de[numero] = sesion.session_id
        return numero

    def pedido(self, sesion: Sesion, acuerdo_id: int) -> Acuerdo:
        for acuerdo in self.acuerdos(sesion):
            if acuerdo.id == acuerdo_id:
                return acuerdo
        raise LookupError

    def decidir(
        self, sesion: Sesion, acuerdo_id: int, estado: Literal["aprobado", "rechazado"], asesor: str
    ) -> Acuerdo | None:
        acuerdo = self.pedido(sesion, acuerdo_id)
        if acuerdo.estado != "pendiente":
            return None
        decidido = replace(acuerdo, estado=estado)
        self.guardados[self.guardados.index(acuerdo)] = decidido
        return decidido


@pytest.fixture(scope="session")
def datos_cuenta() -> DatosSinteticos:
    return generar(date(2026, 12, 21))


@pytest.fixture(scope="session")
def repositorio(datos_cuenta: DatosSinteticos) -> RepositorioCuenta:
    return RepositorioFalso(datos_cuenta)


@pytest.fixture
def cobranza_falsa(repositorio: RepositorioCuenta) -> CobranzaFalsa:
    return CobranzaFalsa(repositorio)


@pytest.fixture
def modelos(
    monkeypatch: pytest.MonkeyPatch, repositorio: RepositorioCuenta, cobranza_falsa: CobranzaFalsa
) -> Iterator[Callable[..., None]]:
    """App real sin base. `modelos(t1, t2, …)` fija el modelo de cada turno que llegue a usarlo.

    Cada turno es el guion de un `ModeloFalso`, un cliente ya hecho o un error que lanzar.
    Atiende siempre Estado de cuenta, sin orquestador.
    """
    monkeypatch.setenv("FECHA_REFERENCIA", "2026-12-21")
    monkeypatch.setattr(api_sesion, "abrir_sesion", lambda *_: ())
    monkeypatch.setattr(modulo_chat, "guardar_turno", lambda *_: None)
    app.dependency_overrides[obtener_database_url] = lambda: "sin-base"
    app.dependency_overrides[repositorio_cuenta] = lambda: repositorio
    app.dependency_overrides[repositorio_cobranza] = lambda: cobranza_falsa
    app.dependency_overrides[agente_fijo] = agente_estado_cuenta

    def fijar(*turnos: Any) -> None:
        pendientes = iter(turnos)

        def fabrica() -> ClienteChat:
            turno = next(pendientes)
            if isinstance(turno, Exception):
                raise turno
            return turno if isinstance(turno, ModeloFalso) else ModeloFalso(turno)

        app.dependency_overrides[fabrica_de_cliente] = lambda: fabrica

    yield fijar
    app.dependency_overrides.clear()
