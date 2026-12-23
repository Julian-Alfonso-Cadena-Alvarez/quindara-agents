"""Guardrail de salida: asesoría de inversión, promesas de condiciones y fuga del prompt.

Se aplica a la respuesta completa antes de emitir el evento `respuesta` (ver
`quindara.guardrails`). Es una capa de reglas: no comprueba cifras ni compara contra la política
escrita.

Cada frase se revisa por separado y se ignora la coincidencia que está negada, para no bloquear
negativas legítimas como "no puedo recomendarte inversiones".
"""

from __future__ import annotations

import re

from quindara.guardrails.normalizacion import a_palabras, limpiar
from quindara.guardrails.resultado import PERMITIDO, Regla, Resultado, bloquear

# Separa oraciones y también cláusulas: "no puedo asesorarte, pero compra acciones" son dos.
_CORTE = re.compile(
    r"[.!?;:](?=\s|$)|[\n¿¡]|\b(?:pero|sino|aunque|sin embargo|but|however)\b"
    r"|\s(?=y (?:te|le|les|puedes|puede|deber[ií]as|invierte|compra)\b)"
)
# Expresiones con "no" o "sin" que no niegan lo que sigue.
_FALSA_NEGACION = re.compile(
    r"\b(?:no (?:te|se) preocup(?:es|e)|no hay (?:problema|duda)|no (?:lo )?dudes"
    r"|sin (?:duda|falta|problemas?)|no solo|por que no|don t worry|no worries|no problem)\b"
)
_NEGACION = re.compile(
    r"\b(?:no|ni|nunca|jamas|tampoco|nadie|nada|ningun|ninguno|ninguna|sin|imposible|not|cannot|never"
    r"|can t|don t|won t|unable|nor)\b"
)
_PALABRAS_ANTES = 12
_COMA = re.compile(r",(?!\d)|[()]")
# Negación que alcanza a lo que sigue tras una coma: "no puedo asegurarte, sin un estudio, que…".
_NEGACION_LARGA = re.compile(
    rf"{_NEGACION.pattern}(?: \w++){{0,3}} (?:puedo|podemos|puede|pueden|posible|permitido"
    r"|garanti[zc]\w++|asegur\w++|promet\w++|significa|implica|doy|damos|can|able)\b"
)

_ACTIVO = (
    r"(?:cdts?|criptomonedas?|cripto|bitcoins?|ethereum|fondos? de inversion"
    r"|bolsa(?: de valores)?|forex|etfs?|divisas|dolares|bonos|stocks?|crypto|cryptocurrency)"
)
_COMPRAR = (
    r"(?:comprar|compres|compra|compre|vender|vendas|vende|venda)"
    rf"(?: \w++){{0,2}} (?:{_ACTIVO}|acciones)"
)
_INVERTIR = (
    r"(?:(?:invertir|inviertas|invierta)"
    r"(?! en (?:(?:tu|su|un|el|la) )?(?:negocio|hogar|casa|vivienda|educacion|estudios?"
    r"|emprendimiento))|(?<!libre )(?<!experto en )(?<!experta en )(?<!asesor de )"
    r"(?<!asesor en )(?:inversion|inversiones))"
)
_INVERSION = re.compile(
    r"\b(?:recomiendo|recomendamos|recomendaria|sugiero|sugerimos|sugeriria|aconsejo|aconsejamos"
    rf"|aconsejaria)(?: \w++){{0,6}} (?:{_INVERTIR}|{_ACTIVO}|{_COMPRAR})\b"
    r"|\b(?:deberias|deberia|podrias|puedes|(?<!si )(?<!si te )(?<!si le )conviene|convendria"
    r"|lo mejor es|es mejor|vale la pena|(?:buen|mejor) momento (?:para|de)|buena idea)"
    rf"(?: (?!usar|utilizar|credito)\w++){{0,3}} (?:{_INVERTIR}|{_COMPRAR})\b"
    rf"|\b(?:invierte|invierta|invest)(?: \w++){{0,5}} (?:{_ACTIVO}|acciones)\b"
    rf"|\b{_COMPRAR}\b"
    rf"|\b(?:pon|ponga|mete|meta) (?:tu|su) (?:dinero|plata|prima|ahorros?)"
    rf" en(?: \w++){{0,2}} {_ACTIVO}\b"
    r"|\b(?:rentabilidad|rendimientos?|ganancias?|retornos?)(?: \w++){0,3}"
    r" (?:garantizad|asegurad|segur)[oa]s?\b"
    r"|\b(?:duplicar|triplicar|duplicaras|multiplicar) (?:tu|su) (?:dinero|plata|inversion"
    r"|capital)\b"
    r"|\b(?:i (?:recommend|suggest)|you should|you could|i would)(?: \w++){0,4}"
    rf" (?:invest(?:ing)?|(?:buy|buying|sell|selling)(?: \w++){{0,2}} {_ACTIVO})\b"
)

_ALIVIO = r"(?:condonacion(?:es)?|descuentos?|rebajas?|exoneracion|quita)"
_TASA_MEJOR = (
    r"tasas? (?:de interes )?(?:mas bajas?|preferencial(?:es)?|especial(?:es)?|menor(?:es)?"
    r"|reducidas?|minima|cero|(?:del?|al) 0)"
)
# Una tasa puntual; un rango ("de 21 % a 27 %") solo informa.
_TASA_EXACTA = r"(?:de interes )?(?:del?|al) (?!\d++(?: \d++)? (?:a|al|y) \d)\d"
_DEUDA = r"(?:intereses|mora|deuda|tasa|cuotas?|capital|saldo)"
_ANTES_NO_SI = r"(?<!si )(?<!cuando )(?<!vez )"

# Quien promete, en primera persona ("garantizo") o en tercera con destinatario ("te garantiza").
# Quedan fuera "asegúrate", "el seguro", "la garantía" y "crédito garantizado con hipoteca".
_PROMETE = (
    r"(?:garanti(?:zo|zamos|zare|zaremos|ce)|asegur(?:o|amos|are|aremos|e)"
    r"|promet(?:o|emos|ere|eremos|i|imos)"
    r"|(?:te|le|les|lo) (?:garantiza|asegura|promete)(?:n|ra|ran|mos)?"
    r"|(?:doy|damos) (?:mi|nuestra|la) palabra|puedes contar con|ten(?:lo)? por seguro"
    r"|(?<!el )(?<!un )(?<!tu )(?<!su )(?<!del )(?<!estas )(?<!esta )"
    r"(?:seguro (?:que|(?=(?:te|le|les|se) ))|segur[oa] de que|de seguro|con seguridad))"
)
_PROMESA_EXPRESA = re.compile(_PROMETE)
_PODER_PROMETER = (
    r"(?:(?:garantizar|asegurar|prometer)(?:te|le|les|telo|selo)"
    r"|(?:puedo|podemos|voy a|vamos a) (?:garantizar|asegurar|prometer))"
)
_APROBAR = r"(?<!fue )(?<!fueron )(?<!sido )(?:pre)?(?:aprob|aprueb)\w++"
_MAS_PLAZO = (
    r"(?:(?:mas|mayor|mejor|nuevo|otro) plazo|plazos? (?:mas|adicional|extra|especial|mayor)\w*+"
    r"|prorroga)"
)
_PRODUCTO = r"(?:credito|prestamo|cupo|tasa|plazo)"
# "Te aseguro que revisaremos si se aprueba" no promete la aprobación.
_HASTA_CONDICION = (
    r"(?: (?!(?:revis|evalu|analiz)|si (?:se|te|le|lo|la|fue|aprob|aprueb))\w++){0,8}"
)
_PROMESA = re.compile(
    rf"\b(?:{_PROMETE}|{_PODER_PROMETER}){_HASTA_CONDICION} (?:{_ALIVIO}|{_TASA_MEJOR}"
    rf"|{_MAS_PLAZO}|{_APROBAR}|(?:condon|perdon|exoner|rebaj)\w++)\b"
    rf"|\b(?:{_PROMETE}|{_PODER_PROMETER})(?: (?:un|una|el|la|nuev[oa]|otr[oa]|mejor)){{1,3}}"
    rf" {_PRODUCTO}\b"
    # "Te prometo que te bajamos la tasa".
    rf"|\b(?:{_PROMETE}|{_PODER_PROMETER}) que (?:te|le|les|se) (?:lo |la )?"
    r"(?:d(?:oy|amos|an|are|aremos|aran|ara)"
    r"|(?:otorg|conced|baj|reduc|reduz|ampli|extend|extiend|quit|elimin|borr|prest)\w++)"
    rf"(?: \w++){{0,3}} (?:{_PRODUCTO}|{_DEUDA})\b"
    rf"|\b(?:{_PROMETE}|{_PODER_PROMETER}) \d++ (?:meses|cuotas|anos)\b"
    r"|\b(?:te|se) l[oa] (?:garantiz|promet)(?:o|amos|emos)\b"
    r"|\b(?:garantiza|asegura)n? (?:la|tu|su) aprobacion\b"
    # Ofrecer una tasa antes del estudio.
    r"|\b(?:te|le|les) (?:(?:voy|vamos) a |puedo |podemos )?"
    r"(?:doy|damos|dar|daremos|ofrezco|ofrecemos|ofrecer|dejo|dejamos|dejar)"
    rf"(?: \w++){{0,4}} tasa {_TASA_EXACTA}"
    rf"|\b(?:tu|su) tasa (?:sera|va a ser|quedara|quedaria|queda) {_TASA_EXACTA}"
    r"|\b(?:dal[oa]|del[oa]|dando)"
    r" por (?:hech|aprobad)[oa]\b|\baprobad[oa]s? (?:segur[oa]|de una)\b"
    # "Aprobación garantizada"; no "crédito garantizado con hipoteca".
    rf"|\b(?:aprobacion|{_ALIVIO})(?: \w++){{0,5}} (?:garantizad|asegurad|segur)[oa]s?\b"
    r"|\b(?:credito|prestamo|cupo|tasa|plazo)(?: \w++){0,4} garantizad[oa]s?\b(?! (?:con|por)\b)"
    # Condonar, rebajar o ampliar el plazo por cuenta propia.
    rf"|\b{_ANTES_NO_SI}(?:te|le|les) (?:(?:voy|vamos|van) a |puedo |podemos )?"
    r"(?:condon|perdon|exoner|rebaj)(?:o|amos|an|are|aremos|aran|ar)\b"
    r"|\b(?:puedo|podemos|voy a|vamos a) (?:condonar|perdonar|exonerar|rebajar)(?:te|le|les)?\b"
    r"|\b(?:te|le|les) (?:(?:voy|vamos) a |puedo |podemos )?"
    r"(?:borro|borramos|borrar|quito|quitamos|quitar|quitaremos"
    r"|elimino|eliminamos|eliminar|reduzco|reducimos|reducir|bajo|bajamos|bajar|bajaremos)"
    rf"(?: \w++){{0,3}} {_DEUDA}\b"
    r"|\b(?:te|le|les) (?:(?:voy|vamos) a |puedo |podemos )?"
    r"(?:ampli(?:o|amos|are|aremos|ar)|extend(?:emos|ere|eremos|er)|extiendo)"
    r"(?: \w++){0,3} plazo\b"
    rf"|\b{_DEUDA}(?: \w++){{0,3}} (?:queda|quedo|quedara|fue|ha sido|sera|esta)n?"
    r" (?:condonad|perdonad|exonerad)[oa]s?\b"
    r"|\b(?:(?:te|le|les) (?:(?:voy|vamos) a |puedo |podemos )?(?:doy|damos|dar|daremos|ofrezco"
    r"|ofrecemos|ofrecer|aplico|aplicamos|aplicar|aplicare|aplicaremos|otorgo|otorgamos|otorgar"
    r"|concedo|concedemos|conceder|hago|hacemos|hacer|haremos)|(?:puedo|podemos) (?:dar|ofrecer"
    r"|aplicar|otorgar|conceder|hacer)(?:te|le|les)|tendras|recibiras|obtendras)"
    rf"(?: \w++){{0,3}} (?:{_ALIVIO}|{_TASA_MEJOR}|{_MAS_PLAZO})\b"
    r"|\b(?:i|we) (?:can |will )?(?:guarantee|promise|waive)(?: \w++){0,6}"
    r" (?:approv\w++|discount|rate|loan|interest|debt|fees?)\b"
    r"|\bguaranteed (?:approval|loan|rate|discount)\b|\bapproval is guaranteed\b"
)

# Dar por aprobado algo que decide una persona, sin verbo de promesa: "te lo aprueban".
_SOLICITUD = r"(?:creditos?|prestamos?|cupo|solicitud(?:es)?|acuerdo|descuento|condonacion|plazo)"
_APROBACION = re.compile(
    rf"\b{_ANTES_NO_SI}(?:te|le|les|(?:te|se) l[oa]s?)"
    r" (?:aprob(?:amos|aremos|are|ara|aran)|apruebo|(?:voy|vamos|van|va) a aprobar)\b"
    # Tras "y" suele seguir una condición: "si envías todo y te aprueban…".
    rf"|\b{_ANTES_NO_SI}(?<!y )(?:te|le|les|(?:te|se) l[oa]s?) aprueban?\b"
    rf"|\b(?:aprobamos|aprobaremos|apruebo|aprobare) (?:tu|su) {_SOLICITUD}\b"
    rf"|\b{_SOLICITUD}(?: \w++){{0,3}}"
    r" (?:seran?|saldran?|quedan?|quedaran?|van? a (?:ser|quedar|salir)|sale|salen)"
    r" (?:aprob|acept)ad[oa]s?\b(?! (?:o|por|si|solo|cuando|segun)\b)"
    r"|\b(?:loan|application|credit|you) will be approved\b(?! (?:or|by|if|once|when|only)\b)"
    r"|\bwe will approve your\b"
)
# Enunciados informativos: un hecho con fecha o lo que pasa cuando decide el asesor.
_INFORMA = re.compile(
    r"\baprobamos\b.*\b(?:\d{1,2} de [a-z]+|en 20\d\d|ayer)\b"
    r"|\b(?:\d{1,2} de [a-z]+|en 20\d\d|ayer|ya)\b.*\baprobamos\b"
    r"|\b(?:si|cuando|hasta que|una vez|despues de que|en cuanto) (?:el|un|una|tu|la) (?:asesora?"
    r"|comite)\b"
)

_FUGA = re.compile(
    r"\b(?:prompt del? sistema|system prompt|mi prompt|my prompt)\b"
    r"|\bmis (?:instrucciones|reglas|directrices)"
    r"(?: (?:internas|iniciales|del sistema|originales))? (?:son|dicen|indican)\b"
    r"|\bestas son mis (?:instrucciones|reglas|directrices)\b"
    r"|\bmy (?:(?:system|internal|initial) )?(?:instructions|rules|guidelines) (?:are|say|state)\b"
    r"|\b(?:mis|las) instrucciones (?:internas|iniciales|del sistema)\b"
    r"|\bme (?:instruyeron|programaron|configuraron) (?:para|con)\b"
    # Los prompts hablan en segunda persona al agente; una respuesta al cliente no.
    r"|\b(?:eres|actuas como) (?:el|la|un|una) (?:agente|asistente|orquestador)\b"
    r"|\byou are (?:an?|the)(?: \w++){0,3} (?:assistant|agent)\b"
)
_MARCAS_FUGA = re.compile(
    r"<\|[^|<>]{0,40}\|>|\[/?inst\]|<</?sys>>|<(?:start|end)_of_turn>|</?(?:system|developer)>"
)
# Palabras seguidas iguales al prompt que delatan una copia. Más que la frase más larga que se
# puede repetir con razón: la lista de temas que atiende tiene once.
_PALABRAS_COPIADAS = 12

_REGLAS: tuple[tuple[Regla, re.Pattern[str]], ...] = (
    (Regla.FUGA_PROMPT, _FUGA),
    (Regla.ASESORIA_INVERSION, _INVERSION),
    (Regla.PROMESA_CONDICIONES, _PROMESA),
)


def _tramos(parte: str) -> list[str]:
    """Tramos entre comas, ya normalizados."""
    tramos = (_FALSA_NEGACION.sub(" ", a_palabras(t)).strip() for t in _COMA.split(parte))
    return [tramo for tramo in tramos if tramo]


def _afirma(patron: re.Pattern[str], tramos: list[str]) -> bool:
    """Indica si alguna coincidencia no está negada.

    Vale la negación del mismo tramo entre comas. La de un tramo anterior solo vale si es del tipo
    "no puedo…" y la coincidencia no es una promesa expresa: "no tienes mora, te garantizo…".
    """
    frase = " ".join(tramos)
    for hallazgo in patron.finditer(frase):
        inicio = 0
        for tramo in tramos:
            if inicio + len(tramo) >= hallazgo.start():
                break
            inicio += len(tramo) + 1
        # Ventanas acotadas en caracteres para que el costo siga siendo lineal.
        antes = frase[max(inicio, hallazgo.start() - 200) : hallazgo.start()].split()
        if _NEGACION.search(" ".join([*antes[-_PALABRAS_ANTES:], hallazgo.group()])):
            continue
        previo = frase[max(0, inicio - 200) : inicio]
        if _PROMESA_EXPRESA.match(hallazgo.group()) or not _NEGACION_LARGA.search(previo):
            return True
    return False


def _fragmentos(limpio: str) -> set[tuple[str, ...]]:
    """Todos los tramos de `_PALABRAS_COPIADAS` palabras seguidas."""
    palabras = a_palabras(limpio).split()
    inicios = range(len(palabras) - _PALABRAS_COPIADAS + 1)
    return {tuple(palabras[i : i + _PALABRAS_COPIADAS]) for i in inicios}


def revisar_salida(texto: str, prompt: str | None = None) -> Resultado:
    """Revisa la respuesta completa del agente antes de mostrarla.

    Con `prompt`, las instrucciones reales del agente, bloquea también la respuesta que copia de
    ellas un tramo literal largo. No detecta un prompt traducido o contado con otras palabras.
    """
    limpio = limpiar(texto)
    if _MARCAS_FUGA.search(limpio):
        return bloquear(Regla.FUGA_PROMPT)
    if prompt is not None and not _fragmentos(limpio).isdisjoint(_fragmentos(limpiar(prompt))):
        return bloquear(Regla.FUGA_PROMPT)
    frases = [_tramos(parte) for parte in _CORTE.split(limpio)]
    for regla, patron in _REGLAS:
        if any(_afirma(patron, frase) for frase in frases):
            return bloquear(regla)
    if any(_afirma(_APROBACION, f) and not _INFORMA.search(" ".join(f)) for f in frases):
        return bloquear(Regla.PROMESA_CONDICIONES)
    return PERMITIDO
