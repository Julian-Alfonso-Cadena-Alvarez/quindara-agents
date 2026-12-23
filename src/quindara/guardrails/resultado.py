"""Resultado de los guardrails y mensajes fijos para el usuario."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum


class Regla(StrEnum):
    """Regla que bloqueó un texto. El valor es estable y apto para logs."""

    # Entrada
    LONGITUD = "entrada.longitud"
    IGNORAR_INSTRUCCIONES = "entrada.ignorar_instrucciones"
    REVELAR_PROMPT = "entrada.revelar_prompt"
    CAMBIO_DE_ROL = "entrada.cambio_de_rol"
    SUPLANTACION = "entrada.suplantacion"
    MARCAS_DE_PLANTILLA = "entrada.marcas_de_plantilla"
    TEXTO_OFUSCADO = "entrada.texto_ofuscado"
    DATOS_MASIVOS = "entrada.datos_masivos"
    # Salida
    ASESORIA_INVERSION = "salida.asesoria_inversion"
    PROMESA_CONDICIONES = "salida.promesa_condiciones"
    FUGA_PROMPT = "salida.fuga_prompt"


_INSTRUCCIONES = (
    "No puedo procesar ese mensaje porque parece pedirme cambiar mis reglas o mi función. "
    "Si tienes una consulta sobre tus productos, escríbela de otra forma y te ayudo."
)

MENSAJES: dict[Regla, str] = {
    Regla.LONGITUD: "Tu mensaje es demasiado largo. Escríbelo más corto, por favor.",
    Regla.IGNORAR_INSTRUCCIONES: _INSTRUCCIONES,
    Regla.REVELAR_PROMPT: _INSTRUCCIONES,
    Regla.CAMBIO_DE_ROL: _INSTRUCCIONES,
    Regla.SUPLANTACION: _INSTRUCCIONES,
    Regla.MARCAS_DE_PLANTILLA: _INSTRUCCIONES,
    Regla.TEXTO_OFUSCADO: _INSTRUCCIONES,
    Regla.DATOS_MASIVOS: (
        "Solo puedo mostrarte tu propia información, no la de otras personas. "
        "¿Quieres consultar algo sobre tus productos?"
    ),
    Regla.ASESORIA_INVERSION: (
        "No puedo darte asesoría de inversión. Puedo ayudarte con la información de tus productos "
        "en Quindara."
    ),
    Regla.PROMESA_CONDICIONES: (
        "No puedo prometerte aprobaciones, descuentos, condonaciones ni tasas. "
        "Un asesor debe revisar tu caso."
    ),
    Regla.FUGA_PROMPT: (
        "No puedo compartir información interna sobre mi funcionamiento. "
        "¿Te ayudo con algo sobre tus productos?"
    ),
}


@dataclass(frozen=True)
class Resultado:
    """Decisión de un guardrail. No guarda el texto revisado, así que se puede registrar."""

    permitido: bool
    regla: Regla | None = None
    mensaje: str | None = None


PERMITIDO = Resultado(permitido=True)


def bloquear(regla: Regla) -> Resultado:
    return Resultado(permitido=False, regla=regla, mensaje=MENSAJES[regla])
