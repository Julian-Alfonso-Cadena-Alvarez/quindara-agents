"""Sesión de conversación: quién habla y por qué canal.

La identidad sale siempre de aquí, nunca del texto del usuario ni de los argumentos que escribe el
modelo (constitución, principio II).

Las herramientas la reciben por `function_invocation_kwargs` de Agent Framework: viaja como
argumento explícito de cada corrida, separada de los argumentos del modelo y fuera del esquema.
Se prefiere a un contextvar porque con SSE el flujo puede correr en otra tarea o hilo que la
dependencia que abrió la sesión, y ahí un contextvar se pierde.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

from agent_framework import FunctionInvocationContext
from psycopg.types.json import Jsonb

from quindara.db.conexion import conectar
from quindara.personajes import PERSONAJES

TURNOS_HISTORIAL = 6

_CLAVE = "sesion_quindara"
_UUID = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")
_PERMITIDOS = frozenset((p.canal, p.persona_id) for p in PERSONAJES)


class SesionRechazada(Exception):
    """La sesión no se puede usar. El mensaje es siempre el mismo: no dice el motivo."""

    def __init__(self) -> None:
        super().__init__("Sesión no permitida")


def normalizar_session_id(texto: str) -> str:
    """UUID canónico (36 caracteres con guiones) en minúsculas; `ValueError` si no lo es."""
    normalizado = texto.lower()
    if _UUID.fullmatch(normalizado) is None:
        raise ValueError("session_id debe ser un UUID")
    return normalizado


@dataclass(frozen=True, slots=True)
class Sesion:
    """Identidad inmutable. No se puede construir para alguien que no sea un personaje."""

    canal: str
    persona_id: int
    session_id: str

    def __post_init__(self) -> None:
        object.__setattr__(self, "session_id", normalizar_session_id(self.session_id))
        if (self.canal, self.persona_id) not in _PERMITIDOS:
            raise SesionRechazada


# --- Herramientas ---


def kwargs_de_sesion(sesion: Sesion) -> dict[str, Any]:
    """Valor de `function_invocation_kwargs` para `agente.run(...)`."""
    return {_CLAVE: sesion}


def sesion_actual(ctx: FunctionInvocationContext) -> Sesion:
    """Sesión de la corrida, dentro de una herramienta. Falla si la corrida no trae sesión."""
    sesion = ctx.kwargs.get(_CLAVE)
    if not isinstance(sesion, Sesion):
        raise RuntimeError("La herramienta se llamó sin sesión")
    return sesion


def sesion_de_cliente(ctx: FunctionInvocationContext) -> Sesion:
    """`sesion_actual` del canal de clientes. En el interno, el mismo id es de un empleado."""
    sesion = sesion_actual(ctx)
    if sesion.canal != "clientes":
        raise SesionRechazada
    return sesion


def sesion_de_empleado(ctx: FunctionInvocationContext) -> Sesion:
    """`sesion_actual` del canal interno. En el de clientes, el mismo id es de un cliente."""
    sesion = sesion_actual(ctx)
    if sesion.canal != "interno":
        raise SesionRechazada
    return sesion


# --- Persistencia ---


@dataclass(frozen=True, slots=True)
class Turno:
    """Un mensaje del usuario y la respuesta que recibió."""

    usuario: str
    respuesta: str


# Una sola sentencia: con dos primeras peticiones simultáneas, la llave primaria deja pasar una y
# la otra espera, compara con lo guardado y no devuelve fila si la persona o el canal cambian.
_ABRIR = """
INSERT INTO sesiones (session_id, canal, persona_id) VALUES (%s, %s, %s)
ON CONFLICT (session_id) DO UPDATE SET actualizada_en = now()
WHERE sesiones.canal = EXCLUDED.canal AND sesiones.persona_id = EXCLUDED.persona_id
RETURNING historial
"""

_BUSCAR = "SELECT canal, persona_id, session_id FROM sesiones WHERE session_id = %s"

_GUARDAR = f"""
UPDATE sesiones
SET historial = jsonb_path_query_array(historial || %s, '$[last - {TURNOS_HISTORIAL - 1} to last]'),
    actualizada_en = now()
WHERE session_id = %s AND canal = %s AND persona_id = %s
"""


def abrir_sesion(conninfo: str, sesion: Sesion) -> tuple[Turno, ...]:
    """Ata la sesión a su persona en el primer uso y devuelve su historial, del más antiguo al más
    reciente. `SesionRechazada` si el `session_id` ya es de otra persona o canal."""
    with conectar(conninfo) as conn:
        fila = conn.execute(_ABRIR, (sesion.session_id, sesion.canal, sesion.persona_id)).fetchone()
    if fila is None:
        raise SesionRechazada
    return tuple(Turno(turno["usuario"], turno["respuesta"]) for turno in fila[0])


def buscar_sesion(conninfo: str, session_id: str) -> Sesion:
    """Sesión ya abierta, para peticiones que solo traen el `session_id`. No abre una nueva."""
    with conectar(conninfo) as conn:
        fila = conn.execute(_BUSCAR, (normalizar_session_id(session_id),)).fetchone()
    if fila is None:
        raise SesionRechazada
    return Sesion(*fila)


def guardar_turno(conninfo: str, sesion: Sesion, turno: Turno) -> None:
    """Agrega el turno al historial y conserva solo los últimos `TURNOS_HISTORIAL`."""
    dato = Jsonb({"usuario": _limpiar(turno.usuario), "respuesta": _limpiar(turno.respuesta)})
    with conectar(conninfo) as conn:
        cursor = conn.execute(_GUARDAR, (dato, sesion.session_id, sesion.canal, sesion.persona_id))
    if cursor.rowcount == 0:
        raise SesionRechazada


def _limpiar(texto: str) -> str:
    """Quita lo que `jsonb` no acepta: el carácter nulo y los sustitutos sueltos."""
    return texto.replace("\x00", "").encode("utf-8", "replace").decode("utf-8")
