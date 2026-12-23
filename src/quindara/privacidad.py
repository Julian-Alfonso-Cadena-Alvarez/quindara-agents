"""Enmascarado de datos personales, valores de nómina y secretos en textos, estructuras y logs.

Uso: `enmascarar_texto`, `enmascarar_estructura` (argumentos de herramientas) y
`configurar_logging`, que se llama una vez al arrancar el proceso.

Regla para números sin separadores ni contexto (un monto y una cédula se ven igual):

- 8 a 10 dígitos seguidos se enmascaran. 7 o menos quedan legibles.
- Quedan legibles si algo indica que son dinero: `$`, COP, "pesos", decimales (`45000000.00`) o
  una palabra como monto, valor, saldo o cuota justo antes.
- Con una palabra como cédula, CC o documento antes, se enmascaran desde 5 dígitos.
- Con puntos de miles solo se enmascara la forma de 10 dígitos (`1.020.304.050`); `45.000.000`
  se lee como monto.

Los valores de nómina (devengado, salario, neto…) se ocultan; los montos de créditos no.

No se detectan: nombres propios sueltos en texto libre, direcciones físicas, documentos de 7
dígitos o menos (o de 8 y 9 con puntos) ni secretos sin una palabra que los anuncie. Una versión de
cuatro partes (`1.2.3.4`) se ve igual que una IP y se oculta.
"""

from __future__ import annotations

import dataclasses
import logging
import re
import unicodedata
from collections.abc import Mapping, Sequence, Set
from datetime import date, time, timedelta
from decimal import Decimal
from typing import overload
from uuid import UUID

NOMBRE = "[NOMBRE]"
DOCUMENTO = "[DOCUMENTO]"
CORREO = "[CORREO]"
TELEFONO = "[TELEFONO]"
DIRECCION = "[DIRECCION]"
IP = "[IP]"
NOMINA = "[NOMINA]"
SECRETO = "[SECRETO]"
CICLO = "[CICLO]"

# Claves -------------------------------------------------------------------------------------

_PALABRAS_PERSONALES = {
    **dict.fromkeys(("nombre", "nombres", "apellido", "apellidos"), NOMBRE),
    **dict.fromkeys(("documento", "cedula", "nit", "pasaporte", "identificacion"), DOCUMENTO),
    **dict.fromkeys(("correo", "correos", "email", "emails", "mail"), CORREO),
    **dict.fromkeys(("telefono", "telefonos", "celular", "celulares", "movil", "phone"), TELEFONO),
    **dict.fromkeys(("direccion", "direcciones"), DIRECCION),
}
# Columnas del esquema que guardan el nombre de una persona sin decirlo.
_CLAVES_PERSONALES = {"aprobado_por": NOMBRE, "aprobada_por": NOMBRE}
# Con una de estas palabras la clave no describe a una persona: nombre_agente, documento_id…
_PALABRAS_NO_PERSONALES = frozenset(
    [
        "agente",
        "herramienta",
        "producto",
        "archivo",
        "politica",
        "tabla",
        "canal",
        "tipo",
        "id",
        "evento",
    ]
)
_PALABRAS_NUMERICAS = frozenset(
    [
        "monto",
        "montos",
        "valor",
        "valores",
        "saldo",
        "saldos",
        "cuota",
        "cuotas",
        "total",
        "capital",
        "interes",
        "intereses",
        "deuda",
        "abono",
        "tokens",
    ]
)
_PALABRAS_NOMINA = frozenset(
    [
        "devengado",
        "devengados",
        "deduccion",
        "deducciones",
        "salario",
        "salarios",
        "sueldo",
        "sueldos",
        "neto",
        "nomina",
        "remuneracion",
        "honorarios",
        "bonificacion",
        "bonificaciones",
        "prima",
        "primas",
        "cesantias",
    ]
)
# "neto" junto a una de estas palabras es de un crédito: saldo_neto, monto_neto.
_PALABRAS_CREDITO = frozenset(["monto", "saldo", "cuota", "capital", "interes", "deuda", "abono"])
_CLAVE_SECRETA = re.compile(
    r"_(?:password|passwd|pwd|contrasena|clave|secret|secreto|credencial|credenciales|authorization"
    r"|bearer|cookie|token|turnstile|apikey|api_key|access_key|private_key|codigo_(?:de_)?acceso"
    r"|session_id|sesion_id|id_sesion)_"
)
# Contadores del proveedor: promptTokenCount, max_token.
_PALABRAS_CONTEO = frozenset(["count", "conteo", "limite", "max", "uso", "usage"])
_CLAVE_IP = re.compile(r"_(?:ips?|ipv[46]|forwarded|(?:client|remote)_addr)_")


def _palabras(clave: str) -> list[str]:
    separada = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", clave)
    plana = unicodedata.normalize("NFKD", separada).encode("ascii", "ignore").decode().lower()
    return re.findall(r"[a-z0-9]+", plana)


def _marca_de_clave(clave: str) -> str | None:
    """Marca que reemplaza el valor de una clave sensible, o None si la clave no lo es."""
    palabras = _palabras(clave)
    unidas = f"_{'_'.join(palabras)}_"
    if _CLAVE_SECRETA.search(unidas) and _PALABRAS_CONTEO.isdisjoint(palabras):
        return SECRETO
    if _CLAVE_IP.search(unidas):
        return IP
    exacta = _CLAVES_PERSONALES.get("_".join(palabras))
    if exacta or not _PALABRAS_NO_PERSONALES.isdisjoint(palabras):
        return exacta
    nomina = _PALABRAS_NOMINA.intersection(palabras)
    if nomina and (nomina != {"neto"} or _PALABRAS_CREDITO.isdisjoint(palabras)):
        return NOMINA
    return next((_PALABRAS_PERSONALES[p] for p in palabras if p in _PALABRAS_PERSONALES), None)


# Texto libre --------------------------------------------------------------------------------

# Inicio y fin de palabra que tratan "_" como separador.
_INI = r"(?<![^\W_])"
_FIN = r"(?![^\W_])"
_NO_DECIMAL = r"(?![.,]\d{1,2}(?!\d))"
_CANTIDAD = r"\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?(?!\d|\.\d)"
_OCTETO = r"(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)"
_IPV4 = rf"{_OCTETO}(?:\.{_OCTETO}){{3}}(?![^\W_]|\.\d)"
_HEX = r"[0-9a-f]{1,4}"

_PATRON = re.compile(
    rf"""
    (?P<conservar>
        {_INI}[0-9a-f]{{8}}(?:-[0-9a-f]{{4}}){{3}}-[0-9a-f]{{12}}{_FIN}          # UUID
      | Decimal\('[^']*'\)
      | (?:\$|{_INI}(?:COP|USD))\s*{_CANTIDAD}
      | (?<!\d){_CANTIDAD}\s*(?:COP|pesos|millones)\b
      | {_INI}(?:montos?|valor(?:es)?|saldos?|cuotas?|total|capital
              |inter[eé]s(?:es)?|deuda|abono|tokens)
        (?:[ _](?:de|del|la|el|es|a|total|cuota|cr[eé]dito|deuda|capital|mensual|pendiente
                 |vencid[oa]|pagar|(?<=saldo[ _])neto|(?<=monto[ _])neto))*
        ['"]?\s*[:=]?\s*['"]?{_CANTIDAD}
    )
    | (?P<secreto>
        (?<!\w)(?:AIza[\w-]{{20,}}|sk-[\w-]{{16,}})                               # claves de API
      )
    | (?P<pre_secreto>
        (?<!\w)Bearer\s+(?=[\w.~+/=-]{{8}})
      | (?<!\w)(?:c[oó]digo[ ]de[ ]acceso|contrase[nñ]a|password|api[ -]key)
        (?:[ \t]*[:=][ \t]*|[ \t]+(?:es[ \t]+)?(?=[^\s'",;]*\d))['"]?
        (?!HTTP/\d|\[)(?=[^\s'",;]{{4}})
      )
      [^\s'",;]+
    | (?P<ip>
        {_INI}(?<!\d\.){_IPV4}
      | (?<![\w:.])
        (?:::(?:ffff:(?:0{{1,4}}:)?)?{_IPV4}
          |(?:(?:{_HEX}:){{7}}{_HEX}
            |{_HEX}(?::{_HEX}){{0,6}}::(?:{_HEX}(?::{_HEX}){{0,6}})?
            |::{_HEX}(?::{_HEX}){{0,6}})
           (?:%\w+)?
           (?:(?=:\d{{1,5}}(?!\w))|(?!\w|:\w|::)))                       # uvicorn: ::1:54321
      )
    | (?P<pre_nomina>
        {_INI}(?:devengados?|deducci[oó]n(?:es)?|salarios?|sueldos?|neto|remuneraci[oó]n
                |honorarios|bonificaci[oó]n(?:es)?|primas?|cesant[ií]as)
        (?:[ _](?:de|del|la|el|es|fue|a|por|total|neto|mensual|b[aá]sico|integral|pagar|mes))*
        ['"]?\s*[:=]?\s*['"]?
      )
      (?!\d{{4}}-\d\d)
      (?:(?:\$|COP)\s*{_CANTIDAD}|\d+(?:[.,]\d+)?\s*millones\b
        |(?:\d{{1,3}}(?:[.,]\d{{3}})+|\d{{5,}})(?:[.,]\d{{1,2}})?(?!\d))
    | (?P<correo>(?<![\w.+%-])[\w.+%-]+(?:@|%40)[\w-]+(?:\.[\w-]+)+)
    | (?P<pre_documento>
        {_INI}(?:c[eé]dulas?|documentos?|identificaci[oó]n|pasaporte|nit|c\.?c\.?
                |(?-i:T\.?I\.?|C\.?E\.?|PPT))
        (?:[\s:=\#.'"()_-]|(?:de|del|ciudadan[ií]a|extranjer[ií]a|identidad|n[uú]mero|nro|no
           |n[°º]|es|id|cliente|titular){_FIN}){{0,15}}+
      )
      (?!\d{{4}}-\d\d-\d\d)                                                     # fecha ISO
      (?:\d{{1,3}}(?:[. ]\d{{3}}){{1,3}}|[A-Z]{{0,3}}\d{{5,15}})(?:-\d)?{_FIN}
    | (?P<pre_telefono>
        {_INI}(?:tel[eé]fonos?|tel|celular(?:es)?|cel|m[oó]vil|whatsapp)
        (?:[\s:=\#.'"()_-]|(?:de|del|n[uú]mero|nro|no|es|cliente|titular){_FIN}){{0,15}}+
      )
      (?!\d{{4}}-\d\d-\d\d)
      \d(?:[ .-]?\d){{6,11}}{_FIN}
    | (?P<telefono>
        {_INI}(?<!\d\.)(?:(?:\+|00)?\(?57\)?[ .-]?)?
        (?:\(?3\d\d\)?[ .-]?\d{{3}}[ .-]?\d\d[ .-]?\d\d
          |\(?60[1-8]\)?[ .-]?\d{{3}}[ .-]?\d{{4}})
        {_FIN}{_NO_DECIMAL}
      )
    | (?P<documento>
        (?<!\*)\*{{3,}}\d{{2,6}}(?!\d)                                               # ****4050
      | {_INI}(?<!\d\.)(?:\d{{8,10}}|\d(?:\.\d{{3}}){{3}}){_FIN}{_NO_DECIMAL}
      )
    """,
    re.VERBOSE | re.IGNORECASE,
)

# Clave seguida de ":" o "=" (JSON, repr, cabecera, clave=valor). La coma es para cabeceras como
# pares: (b'x-api-key', b'…').
_CLAVE = re.compile(
    r"""(?<![\w-])(?P<clave>[^\W\d][\w-]*)(?P<comilla>\\?['"])?"""
    r"""(?P<separador>[ \t]*[:=][ \t]*|\s*,\s*)"""
)
# Detalle de Postgres: Key (documento, canal)=(123, sms) already exists.
_CLAVE_POSTGRES = re.compile(r"(?P<pre>\((?P<clave>[^()]{1,200})\)=\()[^)]*(?P<post>\))")

_ENTRE_COMILLAS = re.compile(
    r"""\s*[bru]?(?P<comilla>\\?['"])(?P<valor>(?:(?!(?P=comilla))(?:\\.|.))*)""", re.DOTALL
)
_YA_ENMASCARADO = re.compile(
    r"""\[(?:NOMBRE|DOCUMENTO|CORREO|TELEFONO|DIRECCION|IP|NOMINA|SECRETO)\]"""
    r"""(?=[\s,;&)}\]'"]|$)"""
)
# Valores sin comillas. HTTP/1.1 es lo que sigue a un parámetro vacío en un log de acceso.
_VALOR_CABECERA = re.compile(r"(?!HTTP/\d)(?P<valor>[^\r\n]+)")
_VALOR_SIN_COMILLAS = {
    # Solo palabras con mayúscula inicial: Ana de la Peña.
    NOMBRE: re.compile(
        r"(?!HTTP/\d)(?P<valor>[A-ZÁÉÍÓÚÑÜ]\w+"
        r"(?:[ \t]+(?:(?:de|del|la|las|los)[ \t]+)*[A-ZÁÉÍÓÚÑÜ]\w+)*)"
    ),
    SECRETO: re.compile(
        r"""(?!HTTP/\d)(?P<valor>(?:(?:Bearer|Basic|Token)[ \t]+)?[^\s&"']*[^\s&"',;)}\]])""",
        re.IGNORECASE,
    ),
    NOMINA: re.compile(
        r"(?:Decimal\(')?(?!\d{4}-\d\d)(?P<valor>(?:(?:\$|COP)[ \t]*)?-?\d+(?:[.,]\d+)*)"
    ),
}
# postgresql://usuario:clave@host. Un puerto (http://host:5173/…) no es una contraseña.
_CLAVE_EN_URL = re.compile(
    r"""(?P<pre>(?<![\w+.-])[a-z][\w+.-]{0,30}://[^\s:/'"]{0,256}:)"""
    r"""(?!\d{1,5}[/?\#])[^\s'"]{1,1024}(?=@)""",
    re.IGNORECASE,
)


def _enmascarar_por_clave(texto: str) -> str:
    """Oculta los valores que siguen a una clave sensible."""
    partes: list[str] = []
    copiado = posicion = 0
    while m := _CLAVE.search(texto, posicion):
        posicion = m.end()
        marca = _marca_de_clave(m["clave"])
        es_par = "," in m["separador"]
        if marca is None or (es_par and not (m["comilla"] and marca == SECRETO)):
            continue
        valor = _ENTRE_COMILLAS.match(texto, posicion)
        if valor is None and not es_par and not _YA_ENMASCARADO.match(texto, posicion):
            patron = _VALOR_SIN_COMILLAS.get(marca)
            es_cabecera = re.search(r"authorization|cookie", m["clave"], re.IGNORECASE)
            if es_cabecera and ":" in m["separador"]:
                patron = _VALOR_CABECERA
            valor = patron.match(texto, posicion) if patron else None
        if valor is None or not valor["valor"]:
            continue
        partes += texto[copiado : valor.start("valor")], marca
        copiado = posicion = valor.end("valor")
    return "".join(partes) + texto[copiado:]


def _reemplazar_postgres(m: re.Match[str]) -> str:
    marca = _marca_de_clave(m["clave"])
    return f"{m['pre']}{marca}{m['post']}" if marca else m[0]


# Grupos que solo capturan lo que anuncia el dato; ese texto se conserva.
_MARCAS_CON_CONTEXTO = {
    "pre_secreto": SECRETO,
    "pre_nomina": NOMINA,
    "pre_documento": DOCUMENTO,
    "pre_telefono": TELEFONO,
}


def _reemplazar(m: re.Match[str]) -> str:
    if m["conservar"]:
        return m[0]
    for grupo, marca in _MARCAS_CON_CONTEXTO.items():
        if m[grupo]:
            return f"{m[grupo]}{marca}"
    if m["secreto"]:
        return SECRETO
    if m["ip"]:
        return IP
    if m["correo"]:
        return CORREO
    return TELEFONO if m["telefono"] else DOCUMENTO


def enmascarar_texto(texto: str) -> str:
    """Reemplaza datos personales, valores de nómina y secretos por marcas como `[CORREO]`."""
    texto = _CLAVE_EN_URL.sub(rf"\g<pre>{SECRETO}", texto)
    texto = _CLAVE_POSTGRES.sub(_reemplazar_postgres, texto)
    return _PATRON.sub(_reemplazar, _enmascarar_por_clave(texto))


# Estructuras --------------------------------------------------------------------------------


@overload
def enmascarar_estructura(valor: Mapping[str, object]) -> dict[str, object]: ...
@overload
def enmascarar_estructura(valor: object) -> object: ...
def enmascarar_estructura(valor: object) -> object:
    """Copia enmascarada de una estructura anidada; la entrada no se modifica.

    El valor completo de una clave sensible se reemplaza por su marca. Los demás textos y enteros
    pasan por las reglas de `enmascarar_texto`. Los objetos desconocidos salen como texto.
    """
    return _enmascarar_valor(valor, "", frozenset())


def _enmascarar_valor(valor: object, clave: str, ancestros: frozenset[int]) -> object:
    if valor is None or isinstance(valor, bool) or valor == "":
        return valor
    marca = _marca_de_clave(clave)
    if marca:
        return marca
    es_cantidad = not _PALABRAS_NUMERICAS.isdisjoint(_palabras(clave))
    if isinstance(valor, str):
        if es_cantidad and re.fullmatch(_CANTIDAD, valor):
            return valor
        return enmascarar_texto(valor)
    if isinstance(valor, int):
        texto = str(valor)
        enmascarado = texto if es_cantidad else enmascarar_texto(texto)
        return valor if enmascarado == texto else enmascarado
    if isinstance(valor, float | Decimal | date | time | timedelta | UUID):
        return valor
    if isinstance(valor, bytes | bytearray):
        return enmascarar_texto(valor.decode(errors="replace"))

    if id(valor) in ancestros:
        return CICLO
    ancestros |= {id(valor)}
    if dataclasses.is_dataclass(valor) and not isinstance(valor, type):
        valor = {c.name: getattr(valor, c.name) for c in dataclasses.fields(valor)}
    if isinstance(valor, Mapping):
        return _enmascarar_mapa(valor, ancestros)
    # Cabecera como par: (b"x-api-key", b"…").
    if isinstance(valor, tuple) and len(valor) == 2:
        nombre = valor[0]
        if isinstance(nombre, str | bytes) and _marca_de_clave(str(nombre)) == SECRETO:
            return (nombre, SECRETO)
    if isinstance(valor, Sequence | Set):
        elementos = [_enmascarar_valor(v, clave, ancestros) for v in valor]
        return tuple(elementos) if isinstance(valor, tuple) else elementos
    return enmascarar_texto(str(valor))


def _enmascarar_mapa(mapa: Mapping[object, object], ancestros: frozenset[int]) -> object:
    resultado: dict[object, object] = {}
    for clave, valor in mapa.items():
        # Una clave también puede ser un dato personal: {"1020304050": …}.
        nueva = _enmascarar_valor(clave, "", ancestros) if isinstance(clave, str | int) else clave
        base, repetida = nueva, 2
        while nueva in resultado:
            nueva = f"{base}#{repetida}"
            repetida += 1
        resultado[nueva] = _enmascarar_valor(valor, str(clave), ancestros)
    return resultado


# Logging ------------------------------------------------------------------------------------

_ATRIBUTOS_ESTANDAR = frozenset(logging.makeLogRecord({}).__dict__) | {"message", "asctime"}


def _enmascarar_argumento(valor: object) -> object:
    """Enmascara un argumento de log sin cambiar los números, que `%d` necesita."""
    if isinstance(valor, int | float | Decimal):
        return valor
    return enmascarar_estructura(valor)


def _enmascarar_mensaje(registro: logging.LogRecord) -> None:
    if not isinstance(registro.msg, str):
        registro.msg = str(enmascarar_estructura(registro.msg))
    argumentos = registro.args
    if not argumentos:
        registro.msg = enmascarar_texto(registro.getMessage())
        return
    if isinstance(argumentos, Mapping):
        registro.args = enmascarar_estructura(argumentos)
    else:
        registro.args = tuple(_enmascarar_argumento(a) for a in argumentos)
    try:
        mensaje = registro.getMessage()
    except Exception:  # plantilla y argumentos no coinciden: logging los imprimiría sin enmascarar
        registro.msg = f"{enmascarar_texto(registro.msg)} [argumentos de log no válidos]"
        registro.args = ()
        return
    final = enmascarar_texto(mensaje)
    # Si el texto ya quedó limpio se conservan plantilla y argumentos: el formatter de acceso de
    # uvicorn los lee por separado.
    if final != mensaje:
        registro.msg, registro.args = final, ()


class FiltroPrivacidad(logging.Filter):
    """Entrega al handler una copia enmascarada del registro; el original no se modifica.

    Va en los handlers, no en los loggers: así también cubre lo que propagan los loggers hijos.
    """

    def filter(self, record: logging.LogRecord) -> logging.LogRecord:
        copia = logging.makeLogRecord(record.__dict__)
        try:
            _enmascarar_mensaje(copia)
            if copia.exc_info and not copia.exc_text:
                copia.exc_text = logging.Formatter().formatException(copia.exc_info)
            # Sin exc_info ningún formatter puede volver a escribir la excepción original.
            copia.exc_info = None
            if copia.exc_text:
                copia.exc_text = enmascarar_texto(copia.exc_text)
            if copia.stack_info:
                copia.stack_info = enmascarar_texto(copia.stack_info)
            for clave, valor in record.__dict__.items():
                if clave not in _ATRIBUTOS_ESTANDAR:
                    copia.__dict__[clave] = _enmascarar_valor(valor, clave, frozenset())
        except Exception:  # un log nunca debe tumbar la aplicación ni salir sin enmascarar
            estandar = {k: v for k, v in record.__dict__.items() if k in _ATRIBUTOS_ESTANDAR}
            copia = logging.makeLogRecord(estandar)
            copia.msg, copia.args = "[registro omitido: no se pudo enmascarar]", ()
            copia.exc_info = copia.exc_text = copia.stack_info = None
        return copia


def configurar_logging(nivel: int | str = logging.INFO) -> None:
    """Instala el enmascarado en todos los handlers existentes; se puede llamar varias veces.

    Si el logger raíz no tiene handlers, agrega uno a stderr. Un handler creado después no queda
    cubierto: hay que volver a llamar la función o agregarle `FiltroPrivacidad`.
    """
    raiz = logging.getLogger()
    raiz.setLevel(nivel)
    if not raiz.handlers:
        consola = logging.StreamHandler()
        consola.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
        raiz.addHandler(consola)
    # Algunas bibliotecas (uvicorn) ponen handlers propios en sus loggers.
    otros = [x for x in logging.Logger.manager.loggerDict.values() if isinstance(x, logging.Logger)]
    for logger in (raiz, *otros):
        for handler in logger.handlers:
            if not any(isinstance(f, FiltroPrivacidad) for f in handler.filters):
                handler.addFilter(FiltroPrivacidad())
