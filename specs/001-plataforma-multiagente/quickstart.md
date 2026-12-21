# Quickstart

1. `cp .env.example .env` y poner la clave gratis de Gemini.
2. `make setup` (uv sync) y `make up seed` (Postgres con pgvector en Docker y datos sintéticos).
3. `make dev`: API en :8000 y página en :5173.
4. Abrir la página, elegir "clienta al día" y preguntar "¿cuánto debo y cuándo pago?".
5. `make test` corre las pruebas con el modelo falso; `make record` regenera las grabaciones.
