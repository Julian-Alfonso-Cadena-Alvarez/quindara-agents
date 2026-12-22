"""Aplica las migraciones SQL de `data/migrations/` en orden.

Uso: `uv run python -m quindara.db.migrate`.

Lee DATABASE_URL del entorno o, si no está, del `.env` de la raíz del repo. Cada archivo `.sql`
pendiente se aplica una sola vez, en su propia transacción, y queda registrado en
`schema_migrations`.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from quindara.db.conexion import conectar

RAIZ = Path(__file__).resolve().parents[3]
DIRECTORIO_MIGRACIONES = RAIZ / "data" / "migrations"

_CREAR_TABLA_CONTROL = """
CREATE TABLE IF NOT EXISTS schema_migrations (
    version     text PRIMARY KEY,
    aplicada_en timestamptz NOT NULL DEFAULT now()
)
"""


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


def obtener_database_url() -> str:
    """DATABASE_URL del entorno; si falta, del `.env` de la raíz."""
    url = os.environ.get("DATABASE_URL") or leer_env(RAIZ / ".env").get("DATABASE_URL")
    if not url:
        raise RuntimeError("Falta DATABASE_URL (en el entorno o en .env)")
    return url


def listar_migraciones(directorio: Path = DIRECTORIO_MIGRACIONES) -> list[Path]:
    """Archivos `.sql` del directorio, ordenados por nombre (`001_…`, `002_…`)."""
    return sorted(directorio.glob("*.sql"))


def aplicar_migraciones(conninfo: str, directorio: Path = DIRECTORIO_MIGRACIONES) -> list[str]:
    """Aplica las migraciones pendientes y devuelve las versiones aplicadas."""
    aplicadas: list[str] = []
    with conectar(conninfo) as conn:
        with conn.transaction():
            conn.execute(_CREAR_TABLA_CONTROL)
        filas = conn.execute("SELECT version FROM schema_migrations").fetchall()
        ya_aplicadas = {fila[0] for fila in filas}
        for archivo in listar_migraciones(directorio):
            version = archivo.stem
            if version in ya_aplicadas:
                continue
            with conn.transaction():
                conn.execute(archivo.read_bytes())
                conn.execute("INSERT INTO schema_migrations (version) VALUES (%s)", (version,))
            aplicadas.append(version)
    return aplicadas


def main() -> int:
    aplicadas = aplicar_migraciones(obtener_database_url())
    if aplicadas:
        for version in aplicadas:
            print(f"Aplicada: {version}")
    else:
        print("Sin migraciones pendientes.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
