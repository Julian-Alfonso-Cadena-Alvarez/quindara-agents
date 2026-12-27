# Implementation Plan: Plataforma multi-agente de Quindara Financiera

**Branch**: `001-plataforma-multiagente` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

## Summary

Cuatro agentes (Atención al cliente, Estado de cuenta, Cobranza, Talento Humano) y un orquestador con
Microsoft Agent Framework en Python, una API FastAPI que transmite eventos por SSE y una página React
que reproduce conversaciones grabadas o habla con la API en vivo. Todo en servicios gratis.

## Technical Context

**Language/Version**: Python 3.12 (API y agentes); TypeScript (página)

**Primary Dependencies**: Microsoft Agent Framework, FastAPI, Pydantic, psycopg, React + Vite

**Storage**: PostgreSQL 18 con pgvector (Docker en local, Neon en la demo)

**Testing**: pytest con modelo falso; evaluación con el modelo real a mano

**Target Platform**: Contenedor Linux (Render) y sitio estático (Cloudflare Pages)

**Project Type**: Aplicación web (backend + frontend)

**Performance Goals**: primera pantalla de la demo en menos de 10 s; respuesta en vivo en menos de 15 s
con la API despierta

**Constraints**: $0 al mes; capa gratis del modelo; API que se apaga sin uso

**Scale/Scope**: demo de portafolio, decenas de visitas al mes; 200 clientes y 120 empleados sintéticos

## Constitution Check

| Principio | Cómo se cumple | Estado |
|---|---|---|
| I. Solo datos sintéticos | Generador con semilla fija; nombre ficticio Quindara | Pasa |
| II. Identidad desde la sesión | Herramientas con `persona_id` fijado por middleware | Pasa |
| III. Dueño de sus datos | `consultar_<agente>` con lista de permisos y máximo 2 saltos | Pasa |
| IV. Guardrails en código | Middleware de entrada, salida, Ley 2300 y aprobaciones | Pasa |
| V. Evaluable | `evals/datasets` por agente; CI con modelo falso | Pasa |
| VI. Costo cero | Grabaciones estáticas; topes, código e interruptor en la API | Pasa |
| VII. Independencia del proveedor | Cliente compatible con OpenAI configurado por entorno | Pasa |
| VIII. Simplicidad | Un proceso y un Postgres; MCP y A2A en fases posteriores | Pasa |

Re-chequeo después del diseño: sin violaciones.

## Project Structure

### Documentation (this feature)

```text
specs/001-plataforma-multiagente/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/api.md
└── tasks.md
```

### Source Code (repository root)

```text
src/quindara/
├── api/            # FastAPI, SSE, aprobaciones, health
├── orchestrator/   # enrutador y handoff
├── agents/         # atencion_cliente, estado_cuenta, cobranza, talento_humano
├── interagent/     # consultar_<agente>, permisos, saltos
├── tools/          # repositorios SQL y retriever RAG
├── guardrails/     # entrada, salida, Ley 2300, topes, códigos de acceso
├── llm/            # proveedores (Gemini, OpenRouter, Azure) y modelo falso
└── config.py
web/
├── public/recordings/
└── src/{pages,components,api}/
data/{generator,docs,migrations}/
evals/{datasets,run_evals.py}
scripts/record.py
tests/{unit,integration,contract}/
```

**Structure Decision**: aplicación web con backend en `src/quindara` y frontend en `web/`.

## Complexity Tracking

Sin violaciones que justificar.
