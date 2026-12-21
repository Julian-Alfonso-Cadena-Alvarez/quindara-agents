# Quindara Agents

Plataforma multi-agente de IA para **Quindara Financiera**, una financiera ficticia: un orquestador y
cuatro agentes (Atención al cliente, Estado de cuenta, Cobranza y Talento Humano) que se piden
información entre sí, con una página web que los reúne.

> **Demo:** la URL pública llega con la fase 1. El reclutador podrá ver todo sin clonar ni instalar nada.

## Qué demuestra

- Orquestación multi-agente con traspaso entre agentes (Microsoft Agent Framework, Python).
- Agentes que se consultan entre sí con permisos y límite de saltos.
- Tool calling sobre SQL con identidad fijada por la sesión, y RAG sobre políticas.
- Humano en el ciclo para acuerdos de pago y vacaciones.
- Guardrails en código, evaluación en CI y demo pública a $0 al mes.

## Estado

Planificación terminada con [Spec Kit](https://github.com/github/spec-kit):

- [Plan general](docs/plan.md)
- [Constitución](.specify/memory/constitution.md)
- [Especificación, plan técnico y tareas](specs/001-plataforma-multiagente/)

Todos los datos son sintéticos. Ningún nombre, política o cifra viene de una empresa real.

## Summary (English)

Portfolio project: a multi-agent AI platform for a fictional lender, with an orchestrator, four
specialized agents that query each other, a web demo reachable from a single URL, guardrails and
evaluations. Planned with Spec Kit; implementation starts with phase 1.
