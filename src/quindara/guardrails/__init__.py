"""Guardrails de entrada y de salida: reglas propias en código, sin modelo juez.

Uso previsto en cada turno (T011):

1. `revisar_entrada(mensaje)` antes de llamar al modelo. Si no lo permite, el modelo no se llama y
   se responde con `resultado.mensaje`.
2. `revisar_salida(respuesta, prompt)` sobre la respuesta **completa**, antes de emitir el evento
   SSE `respuesta`. El contrato solo define ese evento, con el texto entero (no hay uno por token),
   así que ninguna respuesta se muestra sin revisar. Si algún día se transmite por partes, hay que
   retener el texto hasta revisarlo completo.

El resultado lleva la regla que se activó, apta para logs: nunca incluye el texto revisado.

Alcance real: son listas de patrones en español e inglés y solo una capa de defensa. Quien reformule
lo suficiente las evade, y también pueden equivocarse con una frase legítima. Lo que impide ver
datos de otra persona es el diseño: las herramientas reciben la identidad desde la sesión, nunca
desde el texto (principio II de la constitución), y los compromisos quedan pendientes de una
persona (principio IV). Ninguna regla de aquí reemplaza esos controles.
"""

from quindara.guardrails.entrada import LONGITUD_MAXIMA, revisar_entrada
from quindara.guardrails.resultado import MENSAJES, Regla, Resultado
from quindara.guardrails.salida import revisar_salida

__all__ = [
    "LONGITUD_MAXIMA",
    "MENSAJES",
    "Regla",
    "Resultado",
    "revisar_entrada",
    "revisar_salida",
]
