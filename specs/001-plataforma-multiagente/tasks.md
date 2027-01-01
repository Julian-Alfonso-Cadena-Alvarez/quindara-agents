---
description: "Tareas de la plataforma multi-agente de Quindara"
---

# Tasks: Plataforma multi-agente de Quindara Financiera

**Input**: `specs/001-plataforma-multiagente/`

**Tests**: incluidas, porque la constitución (principio V) las exige.

## Phase 1: Setup

- [X] T001 Crear estructura de carpetas según plan.md
- [X] T002 Inicializar `pyproject.toml` con uv, ruff y mypy
- [X] T003 [P] Crear `web/` con React + Vite + TypeScript
- [X] T004 [P] `docker-compose.yml` con Postgres + pgvector y Jaeger
- [X] T005 [P] GitHub Actions: lint, tipos y pruebas

## Phase 2: Foundational

- [X] T006 Esquema SQL en `data/migrations/`
- [X] T007 Generador de datos con semilla fija y personajes de la demo en `data/generator/`
- [X] T008 [P] `src/quindara/llm/`: interfaz de proveedor, Gemini y modelo falso
- [X] T009 [P] Middleware de sesión que fija `persona_id` y canal
- [X] T010 [P] Enmascarado de datos personales en logs
- [X] T010b [P] Guardrail de entrada contra inyección de prompt y de salida contra asesoría fuera de política en `src/quindara/guardrails/`
- [X] T011 Endpoint `/chat` con SSE y eventos de `contracts/api.md`
- [X] T012 Reproductor de grabaciones en `web/src/api/`

**Checkpoint**: base lista.

## Phase 3: User Story 1 - Estado de cuenta desde una URL (P1) 🎯 MVP

- [X] T013 [P] [US1] Pruebas de `consultar_creditos` y `proximo_pago` en `tests/unit/`
- [X] T014 [US1] Herramientas `consultar_creditos`, `consultar_pagos`, `proximo_pago` y `generar_certificado_pdf` en `src/quindara/agents/estado_cuenta/tools.py`
- [X] T015 [US1] Agente y prompt en `src/quindara/agents/estado_cuenta/`
- [X] T016 [US1] Página con chat y panel de herramientas en `web/src/pages/Demo.tsx`
- [X] T017 [US1] `scripts/record.py` y primera grabación
- [X] T018 [US1] 10 casos en `evals/datasets/estado_cuenta.jsonl`
- [X] T019 [US1] Publicar en Cloudflare Pages y README que abre con la URL

**Checkpoint**: URL pública con una conversación real grabada.

## Phase 4: User Story 2 - Orquestador y Atención al cliente (P2)

- [X] T020 [P] [US2] Políticas ficticias en `data/docs/` e indexado con embeddings
- [X] T021 [US2] Agente de Atención al cliente con RAG y `crear_pqrs`
- [X] T022 [US2] Enrutador y handoff en `src/quindara/orchestrator/`
- [X] T023 [US2] 60 preguntas de enrutamiento en `evals/datasets/routing.jsonl`
- [X] T024 [US2] Tarjetas de agentes en la página

## Phase 5: User Story 3 - Cobranza y consultas entre agentes (P3)

- [X] T025 [P] [US3] Pruebas de permisos y corte al segundo salto en `tests/unit/test_interagent.py`
- [X] T026 [US3] `src/quindara/interagent/` con `consultar_<agente>`
- [X] T027 [US3] Agente de Cobranza: `consultar_mora`, `simular_acuerdo`, `proponer_acuerdo`
- [X] T028 [US3] Regla de la Ley 2300 en `registrar_gestion` con pruebas de horario
- [X] T029 [US3] `/acuerdos/{id}/aprobar` y vista de asesor
- [X] T030 [US3] Panel en vivo de consultas entre agentes
- [X] T031 [US3] 25 casos de ataque en `evals/datasets/ataques.jsonl` y grabación de un ataque bloqueado

## Phase 6: User Story 4 - Modo en vivo con código (P4)

- [X] T032 [US4] Tabla `codigos_acceso` y `make codigo empresa=X`
- [X] T033 [US4] Topes por sesión, tope diario e interruptor `LIVE_MODE`
- [X] T034 [US4] Límite por IP de códigos equivocados (Turnstile se aplaza: FR-012)
- [X] T035 [US4] Despliegue en Render con Neon; evento `sin_cupo` y vuelta al modo grabado

## Phase 7: User Story 5 - Talento Humano (P5)

- [X] T036 [US5] Datos de empleados, vacaciones y nómina
- [X] T037 [US5] Agente con `saldo_vacaciones`, `solicitar_vacaciones`, `desprendible_nomina`, RAG de reglamento
- [X] T038 [US5] Filtro de agentes por canal y prueba de que no aparece en clientes
- [X] T045 [US5] Vacaciones por conversación: solicitudes y saldo atados a la sesión (migración 010)
- [X] T046 [US5] `GET /vacaciones/{id}` y `POST /vacaciones/{id}/aprobar`
- [X] T047 [US5] Canal interno abierto con código y ficha de la colaboradora
- [X] T048 [US5] Campo `datos` en el evento `herramienta` de Talento Humano
- [X] T049 [US5] Evaluación del canal interno: agente, orquestador y ataques
- [X] T050 [US5] Grabadora para el canal interno y guion de Laura
- [ ] T051 [US5] Página: canal Colaboradores y el detrás de sus respuestas
- [ ] T052 [US5] Página: aprobar las vacaciones como jefe
- [ ] T053 [US5] Página: inicio y reglamento interno en Lineamientos

## Phase 8: User Story 6 - Calidad visible (P6)

- [ ] T039 [US6] `evals/run_evals.py` que publica el reporte en la pestaña Evaluación
- [ ] T040 [US6] Pestañas Cómo funciona y Código
- [ ] T041 [US6] Regrabación de la demo cuando cambia un prompt

## Phase 9: Polish

- [ ] T042 [P] ADRs en `docs/decisiones/`
- [ ] T043 [P] Trazas OpenTelemetry
- [ ] T044 Servidor MCP del core bancario (envuelve `src/quindara/tools/`)

## Dependencies

Setup → Foundational → US1 → US2 → US3; US4 depende de US1; US5 depende de US2; US6 depende de US3.
