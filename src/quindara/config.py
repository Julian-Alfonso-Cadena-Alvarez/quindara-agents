"""Configuración de la aplicación (se completa en la fase Foundational)."""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import date, datetime
from pathlib import Path
from typing import Literal, get_args
from zoneinfo import ZoneInfo

RAIZ = Path(__file__).resolve().parents[2]

# Zona horaria de Quindara: Postgres, cada conexión y el cálculo de "hoy" usan la misma.
ZONA_HORARIA = "America/Bogota"
ZONA = ZoneInfo(ZONA_HORARIA)


def hoy(ahora: datetime | None = None) -> date:
    """Fecha de hoy en Bogotá. `ahora` (con zona horaria) permite fijar el instante en pruebas."""
    momento = datetime.now(ZONA) if ahora is None else ahora.astimezone(ZONA)
    return momento.date()


def leer_env(ruta: Path) -> dict[str, str]:
    """Parser mínimo de `.env`: líneas `CLAVE=valor`, comentarios con `#`, comillas opcionales."""
    valores: dict[str, str] = {}
    if not ruta.is_file():
        return valores
    for linea in ruta.read_text(encoding="utf-8").splitlines():
        linea = linea.strip()
        if not linea or linea.startswith("#") or "=" not in linea:
            continue
        clave, _, valor = linea.partition("=")
        clave = clave.strip().removeprefix("export ").strip()
        valor = valor.strip()
        if len(valor) >= 2 and valor[0] == valor[-1] and valor[0] in "\"'":
            valor = valor[1:-1]
        valores[clave] = valor
    return valores


def leer_entorno() -> dict[str, str]:
    """Variables del `.env` de la raíz más las del entorno, que mandan si no están vacías."""
    return leer_env(RAIZ / ".env") | {clave: valor for clave, valor in os.environ.items() if valor}


def fecha_referencia_desde_entorno() -> date:
    """El "hoy" de los datos: `FECHA_REFERENCIA` (YYYY-MM-DD) o, si no está, hoy en Bogotá.

    Es la única fuente para el generador y para las herramientas: si usaran fechas distintas, los
    días de mora no coincidirían con las cuotas guardadas.
    """
    valor = leer_entorno().get("FECHA_REFERENCIA", "").strip()
    return date.fromisoformat(valor) if valor else hoy()


ProveedorLLM = Literal["openai_compatible", "falso"]
MODELO_EMBEDDING = "gemini-embedding-001"


class ErrorConfiguracion(RuntimeError):
    """Configuración ausente o inválida. El mensaje nunca incluye valores secretos."""


@dataclass(frozen=True)
class ConfigLLM:
    """Proveedor del modelo. La clave queda fuera de `repr`."""

    proveedor: ProveedorLLM
    base_url: str = ""
    modelo: str = ""
    api_key: str = field(default="", repr=False)
    modelo_embedding: str = MODELO_EMBEDDING

    def __post_init__(self) -> None:
        if self.proveedor not in get_args(ProveedorLLM):
            opciones = ", ".join(get_args(ProveedorLLM))
            raise ErrorConfiguracion(f"LLM_PROVIDER debe ser uno de: {opciones}")
        if self.proveedor == "falso":
            return
        requeridas = {
            "LLM_BASE_URL": self.base_url,
            "LLM_API_KEY": self.api_key,
            "LLM_MODEL": self.modelo,
        }
        faltan = [nombre for nombre, valor in requeridas.items() if not valor]
        if faltan:
            raise ErrorConfiguracion(f"Falta {', '.join(faltan)} (en el entorno o en .env)")
        # Con otros caracteres, el cliente HTTP falla con un error que incluye la cabecera completa.
        if not all("!" <= caracter <= "~" for caracter in self.api_key):
            raise ErrorConfiguracion("LLM_API_KEY tiene espacios o caracteres no válidos")


def cargar_config_llm(entorno: Mapping[str, str] | None = None) -> ConfigLLM:
    """Lee `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` y `LLM_EMBEDDING_MODEL`."""
    valores = leer_entorno() if entorno is None else entorno

    def valor(nombre: str) -> str:
        return valores.get(nombre, "").strip()

    # ConfigLLM valida el proveedor en ejecución.
    return ConfigLLM(
        proveedor=valor("LLM_PROVIDER"),  # type: ignore[arg-type]
        base_url=valor("LLM_BASE_URL"),
        modelo=valor("LLM_MODEL"),
        api_key=valor("LLM_API_KEY"),
        modelo_embedding=valor("LLM_EMBEDDING_MODEL") or MODELO_EMBEDDING,
    )
