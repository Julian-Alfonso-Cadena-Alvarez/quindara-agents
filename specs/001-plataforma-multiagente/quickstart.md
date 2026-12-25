# Quickstart

Hace falta Docker, `uv`, Node 24, `pnpm` y GNU Make. `make` sin argumentos lista los comandos.

1. `cp .env.example .env` y poner la clave gratis de Gemini en `LLM_API_KEY`.
2. `make setup` (dependencias de Python y de la web) y `make up seed` (Postgres con pgvector y
   Jaeger en Docker, y datos sintéticos). `make seed` borra los datos actuales y los genera con la
   fecha de hoy. Después, `make index` lee los lineamientos de `data/docs/clientes/` y los guarda con
   embeddings; hay que repetirlo si cambia un documento o `LLM_EMBEDDING_MODEL`.
3. `make dev`: API en :8000 y página en :5173, con el chat en vivo activo. Ctrl-C detiene ambas.
4. Abrir `http://localhost:5173`, pasar al modo en vivo, elegir la clienta al día y preguntar
   "¿Cuánto debo y cuándo pago?".
5. `make test` corre lint, tipos y pruebas con el modelo falso.
6. Con la clave puesta y los datos de hoy (`make seed`), `make eval` corre los casos de evaluación
   de los dos agentes y las 60 preguntas del orquestador (`make eval ARGS="--agente orquestador"` corre
   solo un conjunto; el caso de PQRS crea una fila)
   y `make record` graba el primer guion de `scripts/guiones.json`; para otro,
   `make record ARGS="estado-cuenta-mora-45"`. Los dos llaman al modelo real.
7. `make down` detiene los contenedores sin borrar los datos.
