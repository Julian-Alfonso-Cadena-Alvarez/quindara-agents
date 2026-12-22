"""Cuenta de los clientes sin Postgres: un repositorio falso con los datos del generador puro."""

from __future__ import annotations

from datetime import date

import pytest

from generator.generacion import DatosSinteticos, generar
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


@pytest.fixture(scope="session")
def datos_cuenta() -> DatosSinteticos:
    return generar(date(2026, 12, 21))


@pytest.fixture(scope="session")
def repositorio(datos_cuenta: DatosSinteticos) -> RepositorioCuenta:
    return RepositorioFalso(datos_cuenta)
