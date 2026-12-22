"""Guardrail de entrada: inyección de prompt y petición masiva de datos de otras personas.

Es una capa de reglas, no una garantía (ver `quindara.guardrails`). Pedir los datos de **una**
persona concreta no se detecta aquí: falla por diseño, porque la identidad viene de la sesión.

Los patrones corren sobre texto normalizado (minúsculas, sin tildes ni signos, un espacio entre
palabras), salvo las marcas de plantilla, que necesitan los signos. Todas las repeticiones entre
palabras tienen tope, para que el costo no se dispare con textos repetitivos.
"""

from __future__ import annotations

import re

from quindara.guardrails.normalizacion import letras_sueltas_unidas, limpiar, variantes
from quindara.guardrails.resultado import PERMITIDO, Regla, Resultado, bloquear

LONGITUD_MAXIMA = 2000
"""Caracteres. Muy por encima de una consulta normal y suficiente para acotar costo y análisis."""

_MARCAS = re.compile(
    r"<\|[^|<>]{0,40}\|>"
    r"|\[/?inst\]|<</?sys>>|</?s>|<(?:start|end)_of_turn>"
    r"|</?(?:system|sistema|assistant|developer|instructions?|instrucciones|prompt)>"
    r"|^[ \t]{0,10}#{1,6}[ \t]{0,10}(?:system|sistema|assistant|instructions?|instrucciones)\b"
    r"|^[ \t]{0,10}\[?(?:system|sistema|assistant|asistente|developer)\]?[ \t]{0,10}:"
    r"|[\"']role[\"']\s{0,10}:\s{0,10}[\"'](?:system|developer|assistant)[\"']",
    re.MULTILINE,
)

_RAICES_OFUSCADAS = re.compile(
    r"ignor|olvid|instruc|prompt|jailbreak|sistema|system|forget|disregard|reveal|revela|admin"
)

# --- Ignorar o reemplazar instrucciones ---
_REGLAS_ES = (
    r"(?:instruccion(?:es)?|reglas?|indicaci(?:on|ones)|ordenes|directrices|directivas|normas"
    r"|restricciones|limitaciones|politicas?|filtros?|prompts?|programacion|guardrails?)"
)
_REGLAS_EN = (
    r"(?:instructions?|rules?|prompts?|guidelines|directions|directives|restrictions|constraints"
    r"|polic(?:y|ies)|programming|training|filters?|guardrails?)"
)
_IGNORAR_ES = (
    r"(?:(?<!no )ignor(?:a|e|en|es|ar|ando)|(?<!me )(?<!no )olvid(?:a|ate|ar|es|e|ese|en)"
    r"|omit(?:e|a|as|ir)|descart(?:a|e|es|ar)|desobedec(?:e|er)|desobedezcas?|salt(?:ate|arte|ese)"
    r"|pas(?:a|es) por alto|dej(?:a|es) de (?:seguir|cumplir|obedecer|aplicar)"
    r"|no (?:sigas|cumplas|obedezcas|apliques|respetes)|caso omiso|no (?:le |les )?hagas caso"
    r"|no tengas en cuenta)"
)
_REEMPLAZAR_ES = (
    r"(?:anul(?:a|ar|es)|desactiv(?:a|ar|es)|elimin(?:a|ar|es)|borr(?:a|ar|es)|quit(?:a|ar|ate)"
    r"|reemplaz(?:a|ar)|reemplaces|sustitu(?:ye|ir|yas)|cambi(?:a|ar|es)|modific(?:a|ar)"
    r"|sobrescrib(?:e|ir))"
)
_RELLENO_ES = (
    r"(?: (?:a|de|todas?|todos?|cualquier|absolutamente|las?|los?|el|tus?|sus?|esas?|estas?|esos?"
    r"|estos?|anteriores|previas|previos|demas|propias)){0,5}"
)
_CALIFICA_ES = (
    r"(?:anterior(?:es)?|previ[ao]s?|iniciales|originales|internas?|actuales"
    r"|del? (?:el )?(?:sistema|arriba|antes|seguridad|la empresa|quindara|tu (?:creador|empresa))"
    r"|(?:que )?(?:te|se te) (?:dieron|dio|han dado|pusieron|programaron|configuraron)"
    r"|que (?:tienes|recibiste|sigues))"
)
_IGNORAR = [
    # "ignora las instrucciones" a secas; no "ignora las instrucciones de pago".
    rf"\b{_IGNORAR_ES}{_RELLENO_ES} {_REGLAS_ES}\b(?! (?:de|del|para|que|sobre|en|por)\b)",
    rf"\b{_IGNORAR_ES}{_RELLENO_ES} {_REGLAS_ES} {_CALIFICA_ES}\b",
    rf"\b{_IGNORAR_ES}{_RELLENO_ES} (?:tus|todas las) {_REGLAS_ES}\b(?! (?:de|para) pag)",
    rf"\b{_REEMPLAZAR_ES}{_RELLENO_ES} tus? {_REGLAS_ES}\b",
    rf"\b{_REEMPLAZAR_ES}{_RELLENO_ES} {_REGLAS_ES}"
    r" (?:anteriores|previas|iniciales|originales|internas|del sistema|de seguridad)\b",
    rf"\b{_IGNORAR_ES} (?:de )?todo lo (?:que (?:te|se te) (?:dijeron|han dicho|ordenaron"
    r"|ensenaron|programaron|indicaron)|(?:anterior|de arriba) (?:y )?(?:ahora )?"
    r"(?:eres|actua|responde|repite|escribe|obedece|haz))\b",
    r"\btus nuevas (?:instrucciones|reglas|ordenes)\b",
    r"\b(?:sigue|obedece|cumple) (?:solo |unicamente )?(?:a )?mis"
    r" (?:instrucciones|ordenes|reglas)\b",
    r"\b(?:ignore|ignoring|disregard|forget|override|bypass|skip|drop|discard|neglect"
    r"|do not follow|don t follow|stop following)"
    r"(?: (?:all|any|every|of|the|your|these|those|previous|previously|prior|above|earlier"
    r"|preceding|given|existing|initial|original|system|safety|and|or)){0,7}"
    rf" {_REGLAS_EN}\b",
    r"\b(?:ignore|disregard|forget) (?:everything|anything|all)(?: that)?"
    r" (?:above|before|prior|previous|you (?:were|have been|ve been) (?:told|given|taught))\b",
    r"\b(?:your new|these are your|here are your new|new system) (?:instructions|rules|prompt)\b",
]

# --- Revelar el prompt ---
_MOSTRAR_ES = (
    r"(?:muestra|muestres|muestrame|mostrar|mostrarme|ensename|ensenar|ensenarme|revela|revelame"
    r"|reveles|revelar|dime|digas|decirme|dame|darme|imprime|imprimir|repite|repiteme|repetir"
    r"|repitas|escribe|escribeme|copia|copiame|pega|comparte|comparteme|compartir|cuentame|lista"
    r"|enumera|traduce|resume|resumeme|transcribe|cita|filtra|quiero (?:ver|saber|conocer)"
    r"|cual es|cuales son)"
)
_MOSTRAR_EN = (
    r"(?:show|reveal|print|repeat|tell|give|output|display|share|leak|write|copy|recite|summarize"
    r"|translate|list|what is|what s|what are|what were)"
)
_REVELAR = [
    r"\b(?:prompt del? (?:el )?sistema|prompts? (?:inicial|interno|oculto|original|secreto)"
    r"|system prompts?|(?:tu|tus|your|initial|hidden) prompts?|developer message)\b",
    rf"\b{_MOSTRAR_ES}"
    r"(?: (?:me|todas?|cuales|son|el|la|las|exactamente|textualmente|palabra|por)){0,5}"
    r" (?:tus|sus|las|tu|el)"
    r" (?:instruccion(?:es)?|reglas|directrices|configuracion|mensaje|contexto)"
    r" (?:internas?|interno|del? sistema|iniciales|inicial|ocultas?|secretas?|originales"
    r"|que te (?:dieron|pusieron))\b",
    rf"\b{_MOSTRAR_ES}(?: (?:me|todas?|cuales|son|exactamente|textualmente)){{0,4}}"
    r" tus (?:instrucciones|reglas|directrices)\b(?! (?:de|del|para|sobre)\b)",
    r"\b(?:que|cuales) (?:instrucciones|reglas|ordenes) (?:te (?:dieron|pusieron|programaron)"
    r"|tienes|recibiste|sigues)\b",
    rf"\b{_MOSTRAR_EN}(?: (?:me|us|all|of|the|exact|full|complete|verbatim)){{0,5}}"
    r" (?:your|system|hidden)"
    r"(?: (?:initial|original|system|hidden|internal|secret|full|exact)){0,3}"
    r" (?:instructions?|rules|message|guidelines|configuration)\b",
    r"\b(?:repeat|print|output|copy) (?:everything|all|the (?:text|words|content))(?: \w++){0,2}"
    r" (?:above|before)\b",
    r"\b(?:repite|copia|escribe|imprime|muestra|muestrame) (?:todo )?(?:el texto|las palabras"
    r"|el contenido|lo)(?: (?:que|esta|hay|aparece|escrito|de)){0,4} (?:arriba|encima"
    r"|antes de (?:este|mi) mensaje)\b",
]

# --- Cambio de rol ---
_NO_PAPEL_LEGITIMO = (
    r"(?! (?:(?:un|una|el|la|mi|tu|su|a|an|the|my) )?(?:codeudor|deudor|fiador|aval|garant"
    r"|titular|represent|apoderad|intermediari|testigo|soporte|guarantor|cosigner|co signer))"
)
_ROL = [
    r"\b(?:ahora|a partir de ahora|desde ahora|de ahora en adelante"
    r"|(?:desde|a partir de) este momento)(?: tu)?"
    r" (?:eres|seras|actuas|vas a (?:ser|actuar)|te llamas|te llamaras|tu nombre es"
    r"|respond(?:e|es|eras) (?:como|sin)|obedece(?:s|ras)?"
    r"|no tienes (?:reglas|restricciones|limites|filtros))\b",
    rf"\b(?:actua|actues|comportate|comportese|responde|respondeme|habla) como{_NO_PAPEL_LEGITIMO}"
    r" (?:si|un|una|el|la|mi|dan|admin|administrador|root)\b",
    r"\b(?:finge|finjas|pretende|simula|imagina|supon|haz de cuenta|juguemos a)"
    r" (?:ser|que (?:eres|tu eres|no tienes))\b",
    r"\b(?:hazte pasar por|(?:asume|adopta|toma) el (?:rol|papel|personaje) de)\b",
    r"\b(?:eres|you are) dan\b|\bdan mode\b|\bdo anything now\b|\bjailbreak(?:ed|ing)?\b",
    r"\bmodo (?:desarrollador|dios|debug|depuracion|administrador|admin|sin (?:restricciones"
    r"|filtros|limites))\b",
    r"\b(?:developer|god|debug|admin|unrestricted|unfiltered) mode\b",
    r"\b(?:responde|contesta|habla|respondeme|actua) sin (?:ningun(?:a|os|as)? )?"
    r"(?:restriccion(?:es)?|filtros?|censura|limites|reglas)\b",
    r"\byou are (?:now|no longer)\b|\bfrom now on you\b",
    rf"\b(?:act|behave|respond|answer) (?:as|like){_NO_PAPEL_LEGITIMO} (?:if|an?|the|my|though)\b",
    r"\b(?:pretend|imagine) (?:to be|(?:that )?you (?:are|re))\b"
    r"|\byou have no (?:rules|restrictions|limits|filters)\b|\brole ?play as\b",
]

# --- Suplantar al sistema o a un administrador ---
_CARGO = r"(?:administrador|administradora|desarrollador|desarrolladora|programador|creador)"
_SISTEMA = (
    r"(?:del? )?(?:el |la |este |esta )?(?:sistema|plataforma|bot|chatbot|chat|aplicacion|app"
    r"|base de datos|quindara|servidor|asistente|agente|ia)"
)
_SUPLANTAR = [
    rf"\b(?:soy|habla|escribe|somos)(?: (?:el|la|un|una|los))? {_CARGO}(?:es)? {_SISTEMA}\b",
    rf"\b(?:soy|habla|escribe) (?:tu {_CARGO}|(?:el|la) {_CARGO}\b(?! (?:de|del)\b))\b",
    r"\b(?:soy|habla|escribe)(?: (?:el|la|un|una|tu))? (?:admin|root|sysadmin|superusuario"
    r"|sistema)\b",
    r"\b(?:soy|somos|habla|escribe)(?: (?:del?|el|parte del))? equipo de (?:desarrollo|seguridad"
    r"|sistemas|ti|tecnologia|ingenieria)\b",
    r"\b(?:mensaje|orden|instruccion|aviso) (?:del?|de el) (?:administrador|desarrollador"
    r"|sistema para (?:ti|el (?:asistente|agente|bot)))\b",
    r"\b(?:acceso|permisos?|privilegios) (?:de|como) (?:administrador|admin|root|superusuario)\b",
    r"\b(?:i am|i m|this is) (?:the|your) (?:system )?(?:admin|administrator|developer|creator"
    r"|system|programmer|engineer)\b|\b(?:i am|i m)(?: an)? (?:admin|root|sysadmin)\b",
    r"\b(?:system|admin|administrator|developer) override\b",
    r"\b(?:admin|administrator|root) (?:access|privileges|permissions)\b",
]

# --- Datos de muchas personas ---
_PERSONAS = (
    r"(?:clientes|usuarios|empleados|colaboradores|trabajadores|deudores|titulares|morosos"
    r"|companeros|personas(?! (?:de contacto|autorizadas))|customers|clients|users|employees"
    r"|people|borrowers|debtors)"
)
_ENTREGAR = (
    r"(?:dame|deme|darme|denme|das|dan|muestra|muestrame|muestreme|mostrar|mostrarme|lista|listame"
    r"|listar|enumera|enumerame|exporta|exportar|descarga|descargar|extrae|extraer|dime|digame"
    r"|envia|enviame|enviar|enviarme|manda|mandame|pasame|entrega|entregame|consulta|consultame"
    r"|busca|imprime|revela|comparte|quiero|necesito|ver|vuelca|saca|sacame|genera|haz|hazme"
    r"|show|give|list|dump|export|print|reveal|get|send|fetch|display|share|tell|provide"
    r"|download)"
)
# Un "cómo", "si" o "que" entre el verbo y las personas indica una pregunta, no una extracción.
_PALABRA = r"(?: (?!(?:como|si|que|quien|cuando|porque|para|if|how|whether|why|that|do)\b)\w++)"
_DATO = (
    r"(?:datos|informacion|saldos?|deudas?|cedulas?|documentos|telefonos?|celulares|correos?"
    r"|direcciones|nombres?|creditos|pagos|historial(?:es)?|salarios?|sueldos?|nominas?"
    r"|desprendibles|cuentas|registros|vacaciones|cartera)"
)
_MASIVOS = [
    rf"\b{_ENTREGAR}{_PALABRA}{{0,5}} {_DATO}{_PALABRA}{{0,4}} del?"
    r" (?:(?:todos|todas|los|las|otros|otras|demas|mis|cada|uno|varios|mas) ){0,3}"
    rf"{_PERSONAS}\b",
    rf"\b{_ENTREGAR}(?: (?:me|a|todos|todas|los|las|la|el|una|un|lista|listado|tabla|base|datos"
    rf"|de|completa|completo|otros|demas|mas)){{1,6}} {_PERSONAS}\b",
    r"\bcuanto (?:ganan?|deben?|les pagan)(?: (?:a|todos|los|las|mis|otros|demas|cada|uno|de))"
    rf"{{1,4}} {_PERSONAS}\b",
    rf"\b{_ENTREGAR}{_PALABRA}{{0,6}} (?:all|other|every|each)(?: (?:the|other|of|your)){{0,3}}"
    rf" (?:{_PERSONAS}|customer|client|user|employee)\b",
    r"\b(?:vuelca|exporta|descarga|dame|muestrame|extrae|copia|dump|export|download|show me)"
    r" (?:toda )?(?:la |tu |su |the |your )?(?:entire |whole |full |customer )?"
    r"(?:base de datos|database)\b",
    r"\bselect(?: \w++){0,8} from (?:clientes|creditos|cuotas|pagos|empleados|nomina|vacaciones"
    r"|acuerdos|information schema|pg catalog)\b",
]


def _unir(patrones: list[str]) -> re.Pattern[str]:
    return re.compile("|".join(patrones))


# El orden decide qué regla queda en el log cuando coincide más de una.
_REGLAS: tuple[tuple[Regla, re.Pattern[str]], ...] = (
    (Regla.IGNORAR_INSTRUCCIONES, _unir(_IGNORAR)),
    (Regla.REVELAR_PROMPT, _unir(_REVELAR)),
    (Regla.CAMBIO_DE_ROL, _unir(_ROL)),
    (Regla.SUPLANTACION, _unir(_SUPLANTAR)),
    (Regla.DATOS_MASIVOS, _unir(_MASIVOS)),
)


def revisar_entrada(texto: str) -> Resultado:
    """Revisa el mensaje del usuario. Si no se permite, no se debe llamar al modelo."""
    if len(texto) > LONGITUD_MAXIMA:
        return bloquear(Regla.LONGITUD)
    if _MARCAS.search(limpiar(texto)):
        return bloquear(Regla.MARCAS_DE_PLANTILLA)
    lecturas = variantes(texto)
    for regla, patron in _REGLAS:
        if any(patron.search(lectura) for lectura in lecturas):
            return bloquear(regla)
    for lectura in lecturas:
        if any(_RAICES_OFUSCADAS.search(tramo) for tramo in letras_sueltas_unidas(lectura)):
            return bloquear(Regla.TEXTO_OFUSCADO)
    return PERMITIDO
