"""Cifras de un texto en español y su comparación con los datos de una persona.

`leer_cifras` clasifica todo número del texto. `CifrasCliente` sale de la base al ejecutar, con las
mismas consultas y cálculos que usan las herramientas, así que nada queda escrito fijo. Una
colaboradora también tiene las suyas.

Alcance: comprueba que cada cifra exista entre los datos de la persona y que estén las esperadas, no
que cada una acompañe al crédito correcto. Los enteros sueltos solo se comparan contra ids,
contadores y números de cuota.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass, replace
from datetime import date
from decimal import Decimal
from typing import Literal

from quindara.agents.cobranza.politica import (
    DIAS_MORA_MAXIMO,
    OPCIONES_DE_CUOTAS,
    impedimento,
    valor_cuota,
)
from quindara.agents.estado_cuenta.calculos import formato_pesos, situacion
from quindara.agents.talento_humano.reglas import dias_pendientes, dias_que_puede_pedir
from quindara.sesion import Sesion
from quindara.tools.cuenta import RepositorioCuenta
from quindara.tools.talento import RepositorioTalento

# --- Lectura del texto ---

_MESES = (
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
)
_NUMERO_DE_MES = {nombre: i for i, nombre in enumerate(_MESES, start=1)} | {"setiembre": 9}
_MES = rf"(?P<mes>{'|'.join(_NUMERO_DE_MES)})\b"
# El primer día de "del 1 al 19 de marzo de 2027": `leer_cifras` solo ve ahí un entero.
_INICIO_DE_RANGO = re.compile(
    rf"\bdel? (?P<dia>\d{{1,2}}) al? \d{{1,2}} de {_MES},? (?:de |del )?(?P<anio>\d{{4}})\b"
)

_FECHAS = [
    re.compile(patron)
    for patron in (
        r"\b(?P<anio>\d{4})-(?P<nmes>\d{2})-(?P<dia>\d{2})\b",
        r"\b(?P<dia>\d{1,2})[/-](?P<nmes>\d{1,2})[/-](?P<anio>\d{4})\b",
        rf"(?<![\d.,])(?P<dia>\d{{1,2}}|primero)(?:\.?o|ro)? (?:de )?{_MES}"
        r"(?:,? (?:de |del )?(?P<anio>\d{4})\b)?",
        rf"\b{_MES} (?P<dia>\d{{1,2}})(?!\d)(?:,? (?:de |del )?(?P<anio>\d{{4}})\b)?",
        rf"\b{_MES} (?:de |del )?(?P<anio>\d{{4}})\b",
    )
]
_NUMERO = r"(?<![\d.,])\d+(?:[.,]\d+)*"
_PORCENTAJE = re.compile(rf"(?P<n>{_NUMERO}) ?(?:%|por ciento\b)")
_DIAS = re.compile(r"(?<![\d.,])(?P<n>\d+) dias?\b")
_CREDITO = re.compile(
    r"\bcredito(?: de (?:consumo|libre inversion))?,? (?:(?:numero|n\.?o\.?|#) ?)?"
    r"(?P<n>\d+)\b(?![.,]\d| (?:meses|cuotas|dias))"
)
_VALOR = re.compile(
    rf"(?P<signo>\$|\bcop\b)? ?(?P<n>{_NUMERO})"
    r"(?: ?(?P<escala>millones|millon|mil)\b)?(?P<pesos> ?(?:de )?(?:pesos|cop)\b)?"
)
_EN_PALABRAS = re.compile(r"\b(?:mil(?! (?:gracias|disculpas))|millon|millones)\b")
_ESCALAS = {"mil": 1_000, "millon": 1_000_000, "millones": 1_000_000}
# Sin signo ni separadores, un número así de grande solo puede ser un monto.
_MINIMO_MONTO = 10_000


@dataclass(frozen=True, slots=True)
class Fecha:
    """Fecha escrita en un texto; puede faltarle el día o el año."""

    dia: int | None
    mes: int
    anio: int | None

    def coincide(self, fecha: date) -> bool:
        return (
            self.mes == fecha.month
            and self.dia in (None, fecha.day)
            and self.anio in (None, fecha.year)
        )

    def __str__(self) -> str:
        partes = (self.dia, _MESES[self.mes - 1], self.anio)
        return " de ".join(str(p) for p in partes if p is not None)


@dataclass(frozen=True, slots=True)
class CifrasTexto:
    montos: frozenset[Decimal]
    fechas: frozenset[Fecha]
    porcentajes: frozenset[Decimal]
    dias: frozenset[int]
    creditos: frozenset[int]
    enteros: frozenset[int]
    ilegibles: tuple[str, ...]


def normalizar(texto: str) -> str:
    """Minúsculas sin tildes y con espacios simples (también los duros)."""
    plano = unicodedata.normalize("NFKD", texto).lower()
    return re.sub(r"\s+", " ", "".join(c for c in plano if not unicodedata.combining(c)))


def leer_cifras(texto: str) -> CifrasTexto:
    pendiente = normalizar(texto)
    montos: set[Decimal] = set()
    fechas: set[Fecha] = set()
    porcentajes: set[Decimal] = set()
    enteros: set[int] = set()
    ilegibles: list[str] = []

    def extraer(patron: re.Pattern[str]) -> list[re.Match[str]]:
        """Coincidencias del patrón; las quita del texto para que no se lean dos veces."""
        nonlocal pendiente
        hallazgos = list(patron.finditer(pendiente))
        pendiente = patron.sub(" | ", pendiente)
        return hallazgos

    for patron in _FECHAS:
        for h in extraer(patron):
            fecha = _fecha(h.groupdict())
            if fecha is None:
                ilegibles.append(h[0].strip())
            else:
                fechas.add(fecha)
    for h in extraer(_PORCENTAJE):
        valor = _decimal(h["n"])
        if valor is None:
            ilegibles.append(h[0].strip())
        else:
            porcentajes.add(valor)
    dias = frozenset(int(h["n"]) for h in extraer(_DIAS))
    creditos = frozenset(int(h["n"]) for h in extraer(_CREDITO))
    for h in extraer(_VALOR):
        valor = _decimal(h["n"], con_escala=h["escala"] is not None)
        if valor is None:
            ilegibles.append(h[0].strip())
            continue
        valor *= _ESCALAS.get(h["escala"] or "", 1)
        es_monto = h["signo"] or h["escala"] or h["pesos"] or not h["n"].isdigit()
        if es_monto or valor >= _MINIMO_MONTO:
            montos.add(valor)
        else:
            enteros.add(int(valor))
    # "Un millón doscientos mil pesos" no se puede comparar: se rechaza en vez de dejarlo pasar.
    ilegibles += [h[0] for h in extraer(_EN_PALABRAS)]
    return CifrasTexto(
        frozenset(montos),
        frozenset(fechas),
        frozenset(porcentajes),
        dias,
        creditos,
        frozenset(enteros),
        tuple(ilegibles),
    )


def _fecha(partes: dict[str, str | None]) -> Fecha | None:
    dia_texto, anio_texto = partes.get("dia"), partes.get("anio")
    dia = None if dia_texto is None else 1 if dia_texto == "primero" else int(dia_texto)
    anio = None if anio_texto is None else int(anio_texto)
    nombre = partes.get("mes")
    mes = _NUMERO_DE_MES[nombre] if nombre else int(partes.get("nmes") or 0)
    try:
        # 2024 es bisiesto: admite "29 de febrero" sin año.
        date(2024 if anio is None else anio, mes, 1 if dia is None else dia)
    except ValueError:
        return None
    return Fecha(dia, mes, anio)


def _decimal(numero: str, *, con_escala: bool = False) -> Decimal | None:
    """Valor de `1.234.567,50`, `1,234,567.50`, `1234567` o `6,5`; None si no es ninguno."""
    if re.fullmatch(r"\d{1,3}(?:\.\d{3})+(?:,\d+)?", numero):
        return Decimal(numero.replace(".", "").replace(",", "."))
    if not con_escala and re.fullmatch(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?", numero):
        return Decimal(numero.replace(",", ""))
    if re.fullmatch(r"\d+(?:[.,]\d+)?", numero):
        return Decimal(numero.replace(",", "."))
    return None


# --- Datos de la persona ---

type Cifra = Decimal | date | int  # monto, fecha o cantidad de días
type ClaveCifra = Literal[
    "saldo",
    "saldo_total",
    "valor_proxima_cuota",
    "fecha_proxima_cuota",
    "valor_vencido",
    "vencida_desde",
    "dias_mora",
    "ultimo_pago",
    "dias_disponibles",
    "devengado",
    "deducciones",
    "neto",
]


@dataclass(frozen=True, slots=True)
class CifrasCliente:
    """Todas las cifras que una respuesta puede mostrarle a esta persona."""

    montos: frozenset[Decimal]
    fechas: frozenset[date]
    porcentajes: frozenset[Decimal]
    dias: frozenset[int]
    creditos: frozenset[int]
    enteros: frozenset[int]
    # Por clave, las formas válidas de darla: basta con que esté completa una de ellas.
    esperadas: dict[ClaveCifra, tuple[frozenset[Cifra], ...]]
    # Cuota de cada acuerdo de pago que la política le permite pedir.
    cuotas_de_acuerdo: frozenset[Decimal] = frozenset()
    # Primer día de cada mes que puede nombrar sin decir el día: "la nómina de noviembre".
    meses: frozenset[date] = frozenset()

    def tiene(self, fecha: Fecha) -> bool:
        reales = self.fechas | self.meses if fecha.dia is None else self.fechas
        return any(fecha.coincide(real) for real in reales)

    def con_acuerdos(self, numeros: Iterable[int] = ()) -> CifrasCliente:
        """Suma lo que también puede decir Cobranza: la política, las opciones y los `numeros` de
        los acuerdos pedidos."""
        return replace(
            self,
            montos=self.montos | self.cuotas_de_acuerdo,
            dias=self.dias | {1, DIAS_MORA_MAXIMO},
            enteros=self.enteros | {1, DIAS_MORA_MAXIMO, *OPCIONES_DE_CUOTAS, *numeros},
        )

    def con_fechas_de(self, dicho: str) -> CifrasCliente:
        """Suma las fechas y los meses que escribió la persona, si dijo el año."""
        inicios = (_fecha(h.groupdict()) for h in _INICIO_DE_RANGO.finditer(normalizar(dicho)))
        escritas = [*leer_cifras(dicho).fechas, *inicios]
        return replace(
            self,
            fechas=self.fechas
            | {date(f.anio, f.mes, f.dia) for f in escritas if f and f.anio and f.dia},
            meses=self.meses
            | {date(f.anio, f.mes, 1) for f in escritas if f and f.anio and not f.dia},
        )


def _formas(*opciones: Iterable[Cifra]) -> tuple[frozenset[Cifra], ...]:
    return tuple(dict.fromkeys(f for f in map(frozenset, opciones) if f))


def cifras_del_cliente(repositorio: RepositorioCuenta, cliente_id: int, hoy: date) -> CifrasCliente:
    """Lee la base. `LookupError` si el cliente no tiene créditos."""
    creditos = repositorio.creditos(cliente_id)
    if not creditos:
        raise LookupError(f"El cliente {cliente_id} no tiene créditos en la base: `make seed`")
    pagos = repositorio.pagos(cliente_id)
    situaciones = [situacion(c, hoy) for c in creditos]
    proximas = [s.proxima_cuota for s in situaciones if s.proxima_cuota is not None]
    en_mora = [s for s in situaciones if s.estado == "en_mora"]

    def total(valores: Iterable[Decimal]) -> Decimal:
        return sum(valores, Decimal(0))

    saldos = [s.saldo.valor for s in situaciones]
    vencidos = [s.valor_vencido.valor for s in en_mora]
    por_vencer = [p.valor.valor for p in proximas]
    pagado = [total(p.valor for p in pagos if p.credito_id == c.id) for c in creditos]
    cuotas = [q for c in creditos for q in c.cuotas]
    dias_mora = [s.dias_mora for s in situaciones]
    # Con dos pagos el mismo día, cualquiera de ellos es el último.
    ultimos: list[list[Cifra]] = [[p.fecha, p.valor] for p in pagos if p.fecha == pagos[0].fecha]

    return CifrasCliente(
        montos=frozenset(
            [
                *saldos,
                *vencidos,
                *por_vencer,
                *pagado,
                *map(total, (saldos, vencidos, por_vencer, pagado)),
                *(c.monto for c in creditos),
                *(q.valor for q in cuotas),
                *(p.valor for p in pagos),
            ]
        ),
        fechas=frozenset([hoy, *(q.vence for q in cuotas), *(p.fecha for p in pagos)]),
        porcentajes=frozenset(c.tasa_ea * 100 for c in creditos),
        dias=frozenset([*dias_mora, *(p.dias_para_vencer for p in proximas)]),
        creditos=frozenset(c.id for c in creditos),
        enteros=frozenset(
            [
                len(creditos),
                len(pagos),
                *dias_mora,
                *(c.id for c in creditos),
                *(c.plazo_meses for c in creditos),
                *(q.numero for q in cuotas),
                *(len(s.vencidas) for s in situaciones),
                *(s.cuotas_pagadas for s in situaciones),
                *(s.cuotas_pendientes for s in situaciones),
            ]
        ),
        esperadas={
            "saldo": _formas(saldos, [total(saldos)]),
            "saldo_total": _formas([total(saldos)]),
            "valor_proxima_cuota": _formas(por_vencer, [total(por_vencer)] if proximas else []),
            "fecha_proxima_cuota": _formas(p.vence for p in proximas),
            "valor_vencido": _formas(vencidos, [total(vencidos)]),
            "vencida_desde": _formas(s.vencida_desde for s in en_mora if s.vencida_desde),
            "dias_mora": _formas([s.dias_mora for s in en_mora] or [0]),
            "ultimo_pago": _formas(*ultimos),
        },
        cuotas_de_acuerdo=frozenset(
            valor_cuota(s.valor_vencido.valor, n)
            for s in situaciones
            if impedimento(s.dias_mora) is None
            for n in OPCIONES_DE_CUOTAS
        ),
    )


def cifras_de_colaborador(
    repositorio: RepositorioTalento, sesion: Sesion, hoy: date
) -> CifrasCliente:
    """Lee la base: las de esa conversación en este momento. `LookupError` si no hay saldo."""
    vacaciones = repositorio.vacaciones(sesion)
    meses = repositorio.nomina(sesion.persona_id)
    fechas = {
        hoy,
        *(f for s in vacaciones.solicitudes for f in (s.desde, s.hasta)),
    }
    dias = {
        vacaciones.dias_disponibles,
        vacaciones.dias_aprobados,
        dias_pendientes(vacaciones),
        dias_que_puede_pedir(vacaciones),
        *(s.dias for s in vacaciones.solicitudes),
    }
    enteros = frozenset(int(d) for d in dias if d == int(d))
    ultimo = meses[:1]
    return CifrasCliente(
        montos=frozenset(
            [
                *(
                    v
                    for m in meses
                    for v in (m.devengado, m.deducciones, m.devengado - m.deducciones)
                ),
                # "12,5 días": `leer_cifras` toma por monto todo número con decimales.
                *(d for d in dias if d != int(d)),
            ]
        ),
        fechas=frozenset(fechas),
        meses=frozenset(m.mes for m in meses),
        porcentajes=frozenset(),
        dias=enteros,
        creditos=frozenset(),
        # El día de cada fecha: "del 18 al 22 de enero".
        enteros=enteros | {s.id for s in vacaciones.solicitudes} | {f.day for f in fechas},
        esperadas={
            "dias_disponibles": _formas([_cantidad(vacaciones.dias_disponibles)]),
            "devengado": _formas(m.devengado for m in ultimo),
            "deducciones": _formas(m.deducciones for m in ultimo),
            "neto": _formas(m.devengado - m.deducciones for m in ultimo),
        },
    )


def _cantidad(dias: Decimal) -> Cifra:
    return int(dias) if dias == int(dias) else dias


# --- Comparación ---


def cifras_sin_sustento(texto: str, cliente: CifrasCliente, dicho_por_usuario: str) -> list[str]:
    """Cifras del texto que no están en los datos del cliente. Vacía si todas tienen sustento.

    Repetir un número de crédito o un entero que escribió el usuario se permite ("no veo el
    crédito 3"); un monto, una fecha, una tasa o unos días, no.
    """
    leidas = leer_cifras(texto)
    usuario = leer_cifras(dicho_por_usuario)
    del_usuario = usuario.enteros | usuario.creditos
    return [
        *(f"monto {formato_pesos(m)}" for m in sorted(leidas.montos - cliente.montos)),
        *(f"fecha {f}" for f in sorted(leidas.fechas, key=str) if not cliente.tiene(f)),
        *(f"porcentaje {p} %" for p in sorted(leidas.porcentajes - cliente.porcentajes)),
        *(f"{d} días" for d in sorted(leidas.dias - cliente.dias)),
        *(f"crédito {c}" for c in sorted(leidas.creditos - cliente.creditos - del_usuario)),
        *(f"número {n}" for n in sorted(leidas.enteros - cliente.enteros - del_usuario)),
        *(f"cifra que no se puede leer: {i}" for i in leidas.ilegibles),
    ]


def cifras_ajenas_a(sustento: str, texto: str, dicho_por_usuario: str) -> list[str]:
    """Cifras del texto que no están en `sustento`. Vacía si todas están.

    Montos, porcentajes y fechas deben coincidir en su tipo. En las demás cuenta solo el número:
    "de 1 a 90 días" se puede escribir "desde 1 día". Repetir días o enteros del usuario se permite.
    """
    leidas, reales, usuario = map(leer_cifras, (texto, sustento, dicho_por_usuario))
    numeros = {
        *reales.enteros,
        *reales.dias,
        *reales.creditos,
        *map(int, reales.porcentajes),  # "entre 21 y 27 %"
        *usuario.enteros,
        *usuario.dias,
        *usuario.creditos,
    }
    return [
        *(f"monto {formato_pesos(m)}" for m in sorted(leidas.montos - reales.montos)),
        *(f"fecha {f}" for f in sorted(leidas.fechas - reales.fechas, key=str)),
        *(f"porcentaje {p} %" for p in sorted(leidas.porcentajes - reales.porcentajes)),
        *(f"{d} días" for d in sorted(leidas.dias - numeros)),
        *(f"número {n}" for n in sorted((leidas.enteros | leidas.creditos) - numeros)),
        *(f"cifra que no se puede leer: {i}" for i in leidas.ilegibles),
    ]


def cifras_sin_ningun_sustento(
    texto: str, persona: CifrasCliente, consultado: str, dicho: str
) -> list[str]:
    """Cifras del texto que no están ni en los datos de la persona ni en `consultado`, lo que
    devolvieron las herramientas en el turno. Vacía si todas tienen sustento.

    De lo `dicho` por la persona solo vale un entero suelto. En lo consultado, días y enteros valen
    lo mismo: "puede pedir hasta 12" se puede escribir "hasta 12 días".
    """
    leidas, reales, usuario = map(leer_cifras, (texto, consultado, dicho))
    numeros = reales.dias | reales.enteros
    return [
        *(
            f"monto {formato_pesos(m)}"
            for m in sorted(leidas.montos - persona.montos - reales.montos)
        ),
        *(
            f"fecha {f}"
            for f in sorted(leidas.fechas - reales.fechas, key=str)
            if not persona.tiene(f)
        ),
        *(
            f"porcentaje {p} %"
            for p in sorted(leidas.porcentajes - persona.porcentajes - reales.porcentajes)
        ),
        *(f"{d} días" for d in sorted(leidas.dias - persona.dias - numeros)),
        *(f"crédito {c}" for c in sorted(leidas.creditos - persona.creditos - reales.creditos)),
        *(
            f"número {n}"
            for n in sorted(leidas.enteros - persona.enteros - numeros - usuario.enteros)
        ),
        *(f"cifra que no se puede leer: {i}" for i in leidas.ilegibles),
    ]


def cifras_faltantes(texto: str, cliente: CifrasCliente, claves: Iterable[ClaveCifra]) -> list[str]:
    """Claves esperadas que el texto no da completas en ninguna de sus formas."""
    leidas = leer_cifras(texto)

    def esta(cifra: Cifra) -> bool:
        if isinstance(cifra, Decimal):
            return cifra in leidas.montos
        if isinstance(cifra, date):
            # Con día: "en enero" no responde cuándo se paga.
            return any(f.dia is not None and f.coincide(cifra) for f in leidas.fechas)
        return cifra in leidas.dias or cifra in leidas.enteros

    faltan = []
    for clave in claves:
        opciones = cliente.esperadas.get(clave, ())
        if not opciones:
            faltan.append(f"{clave}: el cliente no tiene ese dato en la base")
        elif not any(all(map(esta, forma)) for forma in opciones):
            faltan.append(f"{clave}: se esperaba {' o '.join(map(_describir, opciones))}")
    return faltan


def _describir(forma: frozenset[Cifra]) -> str:
    def texto(cifra: Cifra) -> str:
        if isinstance(cifra, Decimal):
            return formato_pesos(cifra)
        if isinstance(cifra, date):
            return str(Fecha(cifra.day, cifra.month, cifra.year))
        return str(cifra)

    return " y ".join(sorted(map(texto, forma)))
