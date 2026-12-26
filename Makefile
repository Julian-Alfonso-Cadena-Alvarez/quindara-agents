# Comandos del proyecto. Funcionan igual con sh y con cmd: cada línea es un solo programa, sin
# sintaxis de shell. Los mensajes usan $(info) y no llevan tildes, que cmd puede mostrar mal.

.DEFAULT_GOAL := help
.PHONY: help setup up down migrate seed index dev api web test eval record codigo

# Argumentos opcionales de eval y record, por ejemplo: make eval ARGS="mora-45 --pausa 30"
ARGS ?=

help:
	$(info setup    Instala las dependencias de Python y de la web)
	$(info up       Levanta Postgres y Jaeger en Docker y espera a que respondan)
	$(info down     Detiene los contenedores; los datos se conservan)
	$(info migrate  Aplica las migraciones pendientes)
	$(info seed     Borra los datos actuales y los genera de nuevo con la fecha de hoy)
	$(info index    Indexa los lineamientos de data/docs con el modelo de embeddings configurado)
	$(info dev      API en :8000 y web en :5173; Ctrl-C detiene ambas)
	$(info api      Solo la API)
	$(info web      Solo la web)
	$(info test     Lint, formato, tipos y pruebas de backend y frontend)
	$(info eval     Evalua los agentes y el orquestador con el modelo configurado (ARGS="id --agente orquestador --pausa 30"))
	$(info record   Graba la demo con el modelo configurado (ARGS="id --pausa 30"))
	$(info codigo   Crea un codigo del chat en vivo publico (empresa="Acme"; ARGS="--local" para probar))
	@cd .

setup:
	uv sync --locked
	pnpm --dir web install --frozen-lockfile

up:
	docker compose up -d --wait

down:
	docker compose down

migrate:
	uv run python -m quindara.db.migrate

seed:
	$(info AVISO: se borran los datos actuales de la base y se generan de nuevo.)
	uv run python data/generator/generar.py

index:
	uv run python -m quindara.rag.indexar

# Las dos a la vez, sin un make intermedio que retenga el Ctrl-C.
ifneq ($(filter dev,$(MAKECMDGOALS)),)
MAKEFLAGS += -j2
endif
dev: api web

# Sin codigo de acceso ni topes: solo para desarrollo.
api: export LIVE_MODE ?= local
api:
	uv run python -m uvicorn quindara.api.app:app --port 8000

# Activa el chat en vivo, que solo existe en local; `pnpm run build` no recibe esta variable.
web: export VITE_API_URL ?= http://localhost:8000
web:
	pnpm --dir web run dev --port 5173 --strictPort

test:
	uv run ruff check .
	uv run ruff format --check .
	uv run mypy
	uv run pytest -q
	pnpm --dir web run lint
	pnpm --dir web run test
	pnpm --dir web run build

eval:
	uv run python evals/run_evals.py $(ARGS)

record:
	uv run python scripts/record.py $(ARGS)

# La empresa y las opciones llegan tal cual; el codigo se muestra una sola vez.
codigo:
	uv run python -m quindara.acceso "$(empresa)" $(ARGS)
