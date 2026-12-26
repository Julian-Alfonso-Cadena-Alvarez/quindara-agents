# Quindara Agents

**Demo: https://quindara-agents.pages.dev**

Reproduce una conversación real con el agente y muestra, paso a paso, qué consultó antes de responder. No
hay que instalar nada ni registrarse.

Plataforma multi-agente de IA para **Quindara Financiera**, una financiera ficticia: un orquestador y
cuatro agentes (Atención al cliente, Estado de cuenta, Cobranza y Talento Humano) que se piden
información entre sí, con una página web que los reúne.

## Qué va a demostrar

- Orquestación multi-agente con traspaso entre agentes (Microsoft Agent Framework, Python).
- Agentes que se consultan entre sí con permisos y límite de saltos.
- Tool calling sobre SQL con identidad fijada por la sesión, y RAG sobre políticas.
- Humano en el ciclo para acuerdos de pago y vacaciones.
- Guardrails en código, evaluación en CI y demo pública a $0 al mes.

## Qué hay hoy

El primer agente, **Estado de cuenta**, de punta a punta: responde saldo, cuotas, próximo pago,
historial y certificado de deuda en PDF, con cifras que salen de la base y nunca del modelo.

```text
Página → /chat (SSE) → sesión → guardrail de entrada → agente ⇄ herramientas ⇄ Postgres
                                                         ↓
                                  respuesta ← guardrail de salida
```

El orquestador y los demás agentes están en el [plan de tareas](specs/001-plataforma-multiagente/tasks.md).

## Cómo correrlo

Necesitas Docker, [uv](https://docs.astral.sh/uv/), Node 24, pnpm 12 y GNU Make.

```bash
cp .env.example .env   # y pega tu clave gratis de Gemini en LLM_API_KEY
make setup
make up migrate seed   # Postgres, esquema y datos sintéticos (borra los anteriores)
make index             # lineamientos de data/docs con embeddings (usa la clave de Gemini)
make dev               # API en :8000 y página en :5173
```

`make test` corre todas las pruebas con un modelo falso, sin clave ni costo. `make help` lista el resto.

## Cómo está planeado

Con [Spec Kit](https://github.com/github/spec-kit): [plan general](docs/plan.md),
[constitución](.specify/memory/constitution.md) y
[especificación, plan técnico y tareas](specs/001-plataforma-multiagente/).

Todos los datos son sintéticos. Ningún nombre, política o cifra viene de una empresa real.

## Summary (English)

Portfolio project: a multi-agent AI platform for a fictional lender, with an orchestrator, four
specialized agents that query each other, a web demo reachable from a single URL, guardrails and
evaluations. Planned with Spec Kit. Today the account-statement agent works end to end; the
orchestrator and the other agents come next.
