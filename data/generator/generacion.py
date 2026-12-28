"""Generación pura de los datos sintéticos (sin base de datos).

Toda la aleatoriedad sale de un `random.Random(SEMILLA)`; las fechas, estados y días de mora se
calculan contra una fecha de referencia. Con la misma fecha de referencia el resultado es idéntico.
"""

from __future__ import annotations

import calendar
import random
from dataclasses import dataclass, fields
from datetime import date, datetime, time, timedelta
from decimal import ROUND_CEILING, ROUND_HALF_UP, Decimal
from typing import NamedTuple

from generator import listas
from generator.personajes import (
    AREA_COLABORADORA,
    CARGO_COLABORADORA,
    CREDITOS_PERSONAJES,
    DIAS_MORA_MAXIMO_ACUERDO,
    DIAS_VACACIONES_COLABORADORA,
    MESES_ANTIGUEDAD_COLABORADORA,
    CreditoPersonaje,
)
from quindara.config import ZONA
from quindara.festivos import es_festivo
from quindara.personajes import (
    CLIENTA_AL_DIA,
    CLIENTE_MORA_45,
    CLIENTE_MORA_120,
    COLABORADORA_VACACIONES,
)

SEMILLA = 20261221

TOTAL_CLIENTES = 200
TOTAL_CREDITOS = 300
TOTAL_ACUERDOS = 20
TOTAL_GESTIONES = 150
TOTAL_PQRS = 50
TOTAL_EMPLEADOS = 120
MESES_NOMINA = 12
DIAS_VACACIONES_POR_ANIO = 15  # hábiles

# Aportes del empleado a salud (4 %) y pensión (4 %) que se descuentan del devengado.
PORCENTAJE_DEDUCCIONES = Decimal("0.08")

UN_PESO = Decimal("1")
DOS_DECIMALES = Decimal("0.01")


# Filas por tabla. El orden de los campos es el de las columnas en la base. ---------------------


class Cliente(NamedTuple):
    id: int
    nombre: str
    documento_enmascarado: str


class ClienteCanal(NamedTuple):
    cliente_id: int
    canal: str


class Credito(NamedTuple):
    id: int
    cliente_id: int
    producto: str
    monto: Decimal
    tasa_ea: Decimal
    plazo_meses: int
    estado: str


class Cuota(NamedTuple):
    credito_id: int
    numero: int
    vence: date
    valor: Decimal
    estado: str


class Pago(NamedTuple):
    id: int
    credito_id: int
    fecha: date
    valor: Decimal
    canal: str


class Acuerdo(NamedTuple):
    id: int
    credito_id: int
    cuotas_propuestas: int
    valor_cuota: Decimal
    estado: str
    aprobado_por: str | None
    creado_en: datetime


class Gestion(NamedTuple):
    id: int
    credito_id: int
    canal: str
    fecha_hora: datetime
    resultado: str


class Pqrs(NamedTuple):
    id: int
    cliente_id: int
    tipo: str
    estado: str
    descripcion: str
    creada_en: datetime


class Empleado(NamedTuple):
    id: int
    nombre: str
    cargo: str
    area: str
    fecha_ingreso: date


class Vacacion(NamedTuple):
    empleado_id: int
    dias_disponibles: Decimal


class Nomina(NamedTuple):
    empleado_id: int
    mes: date
    devengado: Decimal
    deducciones: Decimal


@dataclass(frozen=True)
class DatosSinteticos:
    """Todas las filas generadas. El orden de los campos es el orden de inserción (por FK)."""

    fecha_referencia: date
    clientes: list[Cliente]
    clientes_canales: list[ClienteCanal]
    creditos: list[Credito]
    cuotas: list[Cuota]
    pagos: list[Pago]
    empleados: list[Empleado]
    vacaciones: list[Vacacion]
    nomina: list[Nomina]
    acuerdos: list[Acuerdo]
    gestiones: list[Gestion]
    pqrs: list[Pqrs]

    def tablas(self) -> dict[str, list[tuple[object, ...]]]:
        """Filas por nombre de tabla, en orden de inserción."""
        return {
            campo.name: list(getattr(self, campo.name))
            for campo in fields(self)
            if campo.name != "fecha_referencia"
        }


# Columnas de cada tabla, en el orden de los campos de su fila.
COLUMNAS: dict[str, tuple[str, ...]] = {
    "clientes": Cliente._fields,
    "clientes_canales": ClienteCanal._fields,
    "creditos": Credito._fields,
    "cuotas": Cuota._fields,
    "pagos": Pago._fields,
    "empleados": Empleado._fields,
    "vacaciones": Vacacion._fields,
    "nomina": Nomina._fields,
    "acuerdos": Acuerdo._fields,
    "gestiones": Gestion._fields,
    "pqrs": Pqrs._fields,
}


# Utilidades de fechas y montos ---------------------------------------------------------------


def sumar_meses(fecha: date, meses: int) -> date:
    """Suma meses; si el día no existe en el mes destino, usa el último día del mes."""
    indice = fecha.month - 1 + meses
    anio, mes = fecha.year + indice // 12, indice % 12 + 1
    return date(anio, mes, min(fecha.day, calendar.monthrange(anio, mes)[1]))


def valor_cuota_fija(monto: Decimal, tasa_ea: Decimal, plazo_meses: int) -> Decimal:
    """Cuota fija (sistema francés) con la tasa mensual equivalente a la tasa EA."""
    tasa_mensual = (1 + tasa_ea) ** (Decimal(1) / Decimal(12)) - 1
    factor = (1 + tasa_mensual) ** plazo_meses
    return (monto * tasa_mensual * factor / (factor - 1)).quantize(UN_PESO, ROUND_HALF_UP)


def dias_mora(cuotas: list[Cuota], fecha_referencia: date) -> int:
    """Días desde el vencimiento de la cuota vencida más antigua; 0 si no hay vencidas."""
    vencidas = [cuota.vence for cuota in cuotas if cuota.estado == "vencida"]
    return (fecha_referencia - min(vencidas)).days if vencidas else 0


def _momento(dia: date, hora: int, minuto: int) -> datetime:
    return datetime.combine(dia, time(hora, minuto), tzinfo=ZONA)


# Generación ----------------------------------------------------------------------------------


@dataclass(frozen=True)
class _PlanCredito:
    credito_id: int
    cliente_id: int
    producto: str
    monto: Decimal
    tasa_ea: Decimal
    plazo_meses: int
    # Cuota que fija el calendario (ancla) y su fecha de vencimiento.
    numero_ancla: int
    vence_ancla: date
    # Las cuotas 1..cuotas_pagadas están pagadas; las demás no.
    cuotas_pagadas: int


def _nombre_completo(rng: random.Random) -> str:
    nombres = listas.NOMBRES_FEMENINOS if rng.random() < 0.5 else listas.NOMBRES_MASCULINOS
    primero, segundo = rng.sample(listas.APELLIDOS, 2)
    return f"{rng.choice(nombres)} {primero} {segundo}"


def _nombres_unicos(rng: random.Random, cantidad: int, usados: set[str]) -> list[str]:
    resultado: list[str] = []
    while len(resultado) < cantidad:
        nombre = _nombre_completo(rng)
        if nombre not in usados:
            usados.add(nombre)
            resultado.append(nombre)
    return resultado


def _documento(rng: random.Random) -> str:
    return f"****{rng.randint(0, 9999):04d}"


def _generar_clientes(rng: random.Random) -> tuple[list[Cliente], list[ClienteCanal]]:
    fijos = [CLIENTA_AL_DIA, CLIENTE_MORA_45, CLIENTE_MORA_120]
    usados = {personaje.nombre for personaje in fijos}
    nombres = [p.nombre for p in fijos] + _nombres_unicos(rng, TOTAL_CLIENTES - len(fijos), usados)
    clientes = [Cliente(i, nombre, _documento(rng)) for i, nombre in enumerate(nombres, start=1)]
    canales: list[ClienteCanal] = []
    for cliente in clientes:
        elegidos = rng.sample(listas.CANALES_CONTACTO, rng.randint(1, 3))
        orden = sorted(elegidos, key=listas.CANALES_CONTACTO.index)
        canales.extend(ClienteCanal(cliente.id, canal) for canal in orden)
    return clientes, canales


def _plan_personaje(credito: CreditoPersonaje, fecha_ref: date) -> _PlanCredito:
    if credito.dias_mora > 0:
        # La primera cuota no pagada venció exactamente hace `dias_mora` días.
        numero_ancla = credito.cuotas_pagadas + 1
        vence_ancla = fecha_ref - timedelta(days=credito.dias_mora)
    else:
        # Al día: la siguiente cuota vence en 10 días; la anterior ya venció y está pagada.
        numero_ancla = credito.cuotas_pagadas + 1
        vence_ancla = fecha_ref + timedelta(days=10)
    return _PlanCredito(
        credito.credito_id,
        credito.cliente_id,
        credito.producto,
        Decimal(credito.monto).quantize(DOS_DECIMALES),
        credito.tasa_ea,
        credito.plazo_meses,
        numero_ancla,
        vence_ancla,
        credito.cuotas_pagadas,
    )


def _plan_aleatorio(
    rng: random.Random, credito_id: int, cliente_id: int, fecha_ref: date
) -> _PlanCredito:
    producto = rng.choice(sorted(listas.PRODUCTOS))
    monto_min, monto_max, tasa_min, tasa_max = listas.PRODUCTOS[producto]
    monto = Decimal(rng.randint(monto_min // 100_000, monto_max // 100_000) * 100_000)
    pasos_tasa = int((tasa_max - tasa_min) / Decimal("0.0005"))
    tasa = tasa_min + Decimal("0.0005") * rng.randint(0, pasos_tasa)
    plazo = rng.choices(listas.PLAZOS_MESES, weights=listas.PESOS_PLAZOS)[0]
    situacion = rng.choices(("al_dia", "en_mora", "cancelado"), weights=(62, 20, 18))[0]
    if situacion == "cancelado":
        # Todas pagadas; la última venció hace entre 5 días y año y medio.
        numero_ancla, pagadas = plazo, plazo
        vence_ancla = fecha_ref - timedelta(days=rng.randint(5, 540))
    elif situacion == "en_mora":
        # La primera cuota sin pagar es la `numero_ancla`; la mora se concentra en 1–90 días.
        numero_ancla = rng.randint(2, plazo)
        pagadas = numero_ancla - 1
        dias = rng.randint(1, 90) if rng.random() < 0.7 else rng.randint(91, 210)
        vence_ancla = fecha_ref - timedelta(days=dias)
    else:
        # Al día: la próxima cuota vence entre hoy y 27 días; las anteriores están pagadas.
        pagadas = rng.randint(plazo // 3, plazo - 1)
        numero_ancla = pagadas + 1
        vence_ancla = fecha_ref + timedelta(days=rng.randint(0, 27))
    return _PlanCredito(
        credito_id,
        cliente_id,
        producto,
        monto.quantize(DOS_DECIMALES),
        tasa,
        plazo,
        numero_ancla,
        vence_ancla,
        pagadas,
    )


def _cuotas_del_plan(plan: _PlanCredito, fecha_ref: date) -> list[Cuota]:
    valor = valor_cuota_fija(plan.monto, plan.tasa_ea, plan.plazo_meses).quantize(DOS_DECIMALES)
    cuotas: list[Cuota] = []
    for numero in range(1, plan.plazo_meses + 1):
        vence = sumar_meses(plan.vence_ancla, numero - plan.numero_ancla)
        if numero <= plan.cuotas_pagadas:
            estado = "pagada"
        elif vence < fecha_ref:
            estado = "vencida"
        else:
            estado = "pendiente"
        cuotas.append(Cuota(plan.credito_id, numero, vence, valor, estado))
    return cuotas


def estado_credito(cuotas: list[Cuota]) -> str:
    """Estado del crédito derivado de sus cuotas."""
    if all(cuota.estado == "pagada" for cuota in cuotas):
        return "cancelado"
    if any(cuota.estado == "vencida" for cuota in cuotas):
        return "en_mora"
    return "al_dia"


def _generar_creditos(
    rng: random.Random, fecha_ref: date
) -> tuple[list[Credito], list[Cuota], list[Pago]]:
    planes = [_plan_personaje(credito, fecha_ref) for credito in CREDITOS_PERSONAJES]
    # Los clientes no personaje tienen un crédito cada uno y algunos un segundo.
    otros = list(range(len({c.cliente_id for c in CREDITOS_PERSONAJES}) + 1, TOTAL_CLIENTES + 1))
    extra = TOTAL_CREDITOS - len(planes) - len(otros)
    duenos = otros + sorted(rng.sample(otros, extra))
    for credito_id, cliente_id in enumerate(duenos, start=len(planes) + 1):
        planes.append(_plan_aleatorio(rng, credito_id, cliente_id, fecha_ref))

    creditos: list[Credito] = []
    cuotas: list[Cuota] = []
    pagos: list[Pago] = []
    for plan in planes:
        cuotas_credito = _cuotas_del_plan(plan, fecha_ref)
        cuotas.extend(cuotas_credito)
        creditos.append(
            Credito(
                plan.credito_id,
                plan.cliente_id,
                plan.producto,
                plan.monto,
                plan.tasa_ea,
                plan.plazo_meses,
                estado_credito(cuotas_credito),
            )
        )
        for cuota in cuotas_credito:
            if cuota.estado != "pagada":
                continue
            # Se paga entre 5 días antes y 3 días después del vencimiento, nunca después de ayer.
            fecha = cuota.vence + timedelta(days=rng.randint(-5, 3))
            fecha = min(fecha, fecha_ref - timedelta(days=1))
            canal = rng.choices(listas.CANALES_PAGO, weights=listas.PESOS_CANALES_PAGO)[0]
            pagos.append(Pago(len(pagos) + 1, plan.credito_id, fecha, cuota.valor, canal))
    return creditos, cuotas, pagos


def _vacaciones_causadas(ingreso: date, fecha_ref: date) -> Decimal:
    """Días ganados desde el ingreso, sin contar los disfrutados, en medios días."""
    medios_dias = (fecha_ref - ingreso).days * DIAS_VACACIONES_POR_ANIO * 2 // 365
    return (Decimal(medios_dias) / 2).quantize(DOS_DECIMALES)


def _generar_empleados(
    rng: random.Random, fecha_ref: date
) -> tuple[list[Empleado], list[Vacacion], list[Nomina]]:
    empleados = [
        Empleado(
            COLABORADORA_VACACIONES.persona_id,
            COLABORADORA_VACACIONES.nombre,
            CARGO_COLABORADORA,
            AREA_COLABORADORA,
            sumar_meses(fecha_ref, -MESES_ANTIGUEDAD_COLABORADORA),
        )
    ]
    areas = list(listas.AREAS)
    pesos = [listas.AREAS[area][0] for area in areas]
    nombres = _nombres_unicos(rng, TOTAL_EMPLEADOS - 1, {COLABORADORA_VACACIONES.nombre})
    for empleado_id, nombre in enumerate(nombres, start=2):
        area = rng.choices(areas, weights=pesos)[0]
        cargo = rng.choice(listas.AREAS[area][1])[0]
        # Al menos 14 meses de antigüedad, para que tenga los 12 meses de nómina.
        ingreso = fecha_ref - timedelta(days=rng.randint(430, 4000))
        empleados.append(Empleado(empleado_id, nombre, cargo, area, ingreso))

    vacaciones = [
        Vacacion(
            empleado.id,
            DIAS_VACACIONES_COLABORADORA
            if empleado.id == COLABORADORA_VACACIONES.persona_id
            else min(
                (Decimal(rng.randint(0, 60)) / 2).quantize(DOS_DECIMALES),
                _vacaciones_causadas(empleado.fecha_ingreso, fecha_ref),
            ),
        )
        for empleado in empleados
    ]

    salarios = {cargo: base for _, cargos in listas.AREAS.values() for cargo, base in cargos}
    primer_mes = sumar_meses(fecha_ref.replace(day=1), -MESES_NOMINA)
    nomina: list[Nomina] = []
    for empleado in empleados:
        # Salario del cargo con una variación de ±10 %, redondeado a miles.
        variacion = Decimal(rng.randint(90, 110)) / 100
        salario = (salarios[empleado.cargo] * variacion / 1000).quantize(UN_PESO) * 1000
        for mes in range(MESES_NOMINA):
            devengado = Decimal(salario).quantize(DOS_DECIMALES)
            deducciones = (devengado * PORCENTAJE_DEDUCCIONES).quantize(UN_PESO)
            nomina.append(
                Nomina(
                    empleado.id,
                    sumar_meses(primer_mes, mes),
                    devengado,
                    deducciones.quantize(DOS_DECIMALES),
                )
            )
    return empleados, vacaciones, nomina


def _generar_acuerdos(
    rng: random.Random,
    fecha_ref: date,
    creditos: list[Credito],
    cuotas: list[Cuota],
    empleados: list[Empleado],
) -> list[Acuerdo]:
    por_credito: dict[int, list[Cuota]] = {}
    for cuota in cuotas:
        por_credito.setdefault(cuota.credito_id, []).append(cuota)
    personajes = {credito.credito_id for credito in CREDITOS_PERSONAJES}
    # Solo créditos en mora que califican y que no son de personajes (ellos lo piden en la demo).
    candidatos = [
        credito.id
        for credito in creditos
        if credito.estado == "en_mora"
        and credito.id not in personajes
        and dias_mora(por_credito[credito.id], fecha_ref) <= DIAS_MORA_MAXIMO_ACUERDO
    ]
    asesores = [e.nombre for e in empleados if e.area == "Cobranza"]
    acuerdos: list[Acuerdo] = []
    for credito_id in sorted(rng.sample(candidatos, TOTAL_ACUERDOS)):
        vencido = sum(
            (c.valor for c in por_credito[credito_id] if c.estado == "vencida"), Decimal(0)
        )
        propuestas = rng.randint(3, 12)
        valor = (vencido / propuestas).quantize(UN_PESO, ROUND_CEILING).quantize(DOS_DECIMALES)
        estado = rng.choices(("pendiente", "aprobado", "rechazado"), weights=(2, 2, 1))[0]
        aprobado_por = None if estado == "pendiente" else rng.choice(asesores)
        creado = _momento(
            fecha_ref - timedelta(days=rng.randint(1, 30)), rng.randint(8, 17), rng.randint(0, 59)
        )
        acuerdos.append(
            Acuerdo(len(acuerdos) + 1, credito_id, propuestas, valor, estado, aprobado_por, creado)
        )
    return acuerdos


def _generar_gestiones(
    rng: random.Random,
    fecha_ref: date,
    creditos: list[Credito],
    cuotas: list[Cuota],
    canales: list[ClienteCanal],
) -> list[Gestion]:
    por_credito: dict[int, list[Cuota]] = {}
    for cuota in cuotas:
        por_credito.setdefault(cuota.credito_id, []).append(cuota)
    autorizados: dict[int, list[str]] = {}
    for fila in canales:
        autorizados.setdefault(fila.cliente_id, []).append(fila.canal)
    personajes = {credito.credito_id for credito in CREDITOS_PERSONAJES}
    candidatos = [
        (credito, dias_mora(por_credito[credito.id], fecha_ref))
        for credito in creditos
        if credito.estado == "en_mora" and credito.id not in personajes
    ]
    candidatos = [(credito, mora) for credito, mora in candidatos if mora >= 3]
    usados: set[tuple[int, date]] = set()
    gestiones: list[Gestion] = []
    while len(gestiones) < TOTAL_GESTIONES:
        credito, mora = rng.choice(candidatos)
        dia = fecha_ref - timedelta(days=rng.randint(1, min(mora - 1, 60)))
        # Ley 2300: canal autorizado, una vez al día y en horario hábil (aquí, lunes a viernes no
        # festivos, de 8:00 a 18:59).
        if dia.weekday() >= 5 or es_festivo(dia) or (credito.id, dia) in usados:
            continue
        usados.add((credito.id, dia))
        gestiones.append(
            Gestion(
                len(gestiones) + 1,
                credito.id,
                rng.choice(autorizados[credito.cliente_id]),
                _momento(dia, rng.randint(8, 18), rng.randint(0, 59)),
                rng.choice(listas.RESULTADOS_GESTION),
            )
        )
    gestiones.sort(key=lambda g: (g.fecha_hora, g.credito_id))
    return [g._replace(id=i) for i, g in enumerate(gestiones, start=1)]


def _generar_pqrs(rng: random.Random, fecha_ref: date) -> list[Pqrs]:
    filas: list[Pqrs] = []
    for pqrs_id in range(1, TOTAL_PQRS + 1):
        tipo = rng.choice(listas.TIPOS_PQRS)
        filas.append(
            Pqrs(
                pqrs_id,
                rng.randint(1, TOTAL_CLIENTES),
                tipo,
                rng.choices(listas.ESTADOS_PQRS, weights=listas.PESOS_ESTADOS_PQRS)[0],
                rng.choice(listas.DESCRIPCIONES_PQRS[tipo]),
                _momento(
                    fecha_ref - timedelta(days=rng.randint(1, 120)),
                    rng.randint(7, 20),
                    rng.randint(0, 59),
                ),
            )
        )
    return filas


def generar(fecha_referencia: date) -> DatosSinteticos:
    """Genera todos los datos para la fecha de referencia dada (determinista)."""
    rng = random.Random(SEMILLA)
    clientes, clientes_canales = _generar_clientes(rng)
    creditos, cuotas, pagos = _generar_creditos(rng, fecha_referencia)
    empleados, vacaciones, nomina = _generar_empleados(rng, fecha_referencia)
    acuerdos = _generar_acuerdos(rng, fecha_referencia, creditos, cuotas, empleados)
    pqrs = _generar_pqrs(rng, fecha_referencia)
    # Va al final porque el número de sorteos depende del día de la semana.
    gestiones = _generar_gestiones(rng, fecha_referencia, creditos, cuotas, clientes_canales)
    return DatosSinteticos(
        fecha_referencia=fecha_referencia,
        clientes=clientes,
        clientes_canales=clientes_canales,
        creditos=creditos,
        cuotas=cuotas,
        pagos=pagos,
        empleados=empleados,
        vacaciones=vacaciones,
        nomina=nomina,
        acuerdos=acuerdos,
        gestiones=gestiones,
        pqrs=pqrs,
    )
