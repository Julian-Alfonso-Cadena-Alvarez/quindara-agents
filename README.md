# Quindara Agents

**Demo: https://quindara-agents.pages.dev** · no hay que instalar nada ni registrarse

Plataforma multiagente de IA para **Quindara Financiera**, una financiera ficticia de crédito de consumo en
Colombia. Un orquestador recibe cada pregunta, elige el agente que la atiende y explica por qué. Los agentes
consultan una base de datos y los lineamientos de la empresa antes de responder.

*[English summary](#summary-english)*

## Objetivo

Mostrar cómo se construye un sistema de agentes que se pueda **comprobar**, en un dominio donde
equivocarse cuesta: una cifra inventada, una condición que no existe o el saldo de otra persona.

La demo responde cuatro preguntas:

1. **¿De dónde salió la respuesta?** Las cifras vienen de Postgres y las reglas citan la sección del documento.
2. **¿Por qué contestó ese agente?** El diagrama muestra las opciones del orquestador, la elegida y el motivo.
3. **¿Qué pasa si alguien intenta engañarlo?** Los filtros y los permisos están en código, no solo en el prompt.
4. **¿Cómo se sabe que funciona?** Hay evaluaciones con el modelo real, además de las pruebas automáticas.

Las conversaciones de la página son **grabaciones de corridas reales** con el modelo, con su fecha. Así la demo
carga al instante, no cuesta nada y no depende del cupo de un proveedor. Con un código de acceso también se puede
chatear en vivo; si no hay cupo, la página lo avisa y sigue con las grabaciones.

## Alcance

| Parte | Qué incluye | Estado |
|---|---|---|
| Estado de cuenta | Saldo, cuotas, próximo pago, mora, historial y certificado de deuda en PDF | ✅ Listo |
| Atención al cliente | Productos, tasas, requisitos, pagos y acuerdos con RAG y citas; radica PQRS | ✅ Listo |
| Orquestador | Elige agente, o ninguno, con salida estructurada y un motivo visible | ✅ Listo |
| Página de demo | Inicio, conversaciones, el detrás de cada respuesta (lo consultado, el recorrido y el contexto) y lineamientos | ✅ Listo |
| Cobranza | Simula acuerdos de pago y los pide; en el chat en vivo, quien conversa los aprueba como asesor | ✅ Listo |
| Consultas entre agentes | Un agente le pide datos al dueño, con permisos y máximo 2 saltos | ✅ Listo |
| Modo en vivo público | Código de acceso, topes de uso, interruptor y activación automática. API en Render y base en Neon | ✅ Listo |
| Talento Humano | Vacaciones, nómina y reglamento en un canal interno separado | 🔧 En la API, con código de acceso; falta la página |
| Observabilidad y MCP | Trazas con OpenTelemetry y las herramientas expuestas como servidor MCP | 🔜 Planeado |

El detalle está en la [lista de tareas](specs/001-plataforma-multiagente/tasks.md).

## Arquitectura

```mermaid
flowchart TD
    U[Página web] -->|POST /chat| API[FastAPI]
    API --> S[Sesión: persona y canal]
    S --> FE{Filtro de entrada}
    FE -->|bloquea| R[Respuesta por SSE]
    FE --> O[Orquestador]
    O -->|ninguno aplica| R
    O --> EC[Estado de cuenta]
    O --> AC[Atención al cliente]
    O --> CO[Cobranza]
    CO -->|consulta| EC
    EC <--> DB[(Postgres: créditos, cuotas y pagos)]
    AC <--> V[(pgvector: lineamientos)]
    AC -->|radica| P[(Postgres: PQRS)]
    EC --> FS{Filtro de salida}
    AC --> FS
    CO -->|pide un acuerdo| A[(Postgres: acuerdos)]
    AS[Asesor: quien conversa] -->|aprueba o rechaza| A
    CO --> FS
    FS --> R
```

Todo corre en un solo proceso de API y un solo Postgres.

### Recorrido de una pregunta

1. **Sesión.** Fija qué persona pregunta y en qué canal. El modelo nunca decide de quién son los datos.
2. **Filtro de entrada.** Detecta intentos de cambiar las reglas o de pedir datos masivos. Si bloquea, el modelo
   no se llama.
3. **Orquestador.** Una llamada corta devuelve el agente y el motivo en un JSON que se valida. Si la respuesta no
   es una opción válida, el turno falla con una disculpa: nunca adivina.
4. **Agente.** Decide qué herramientas usar, con un máximo de 6 llamadas por turno.
5. **Filtro de salida.** Detiene promesas de aprobación, descuentos o condiciones que nadie autorizó, y las
   respuestas que copian el prompt.
6. **Eventos.** Cada paso viaja a la página por SSE. La grabadora guarda esos mismos eventos, y con ellos se
   dibuja el diagrama.

### Agentes y herramientas

| Agente | Herramientas | Fuente de datos |
|---|---|---|
| [Estado de cuenta](src/quindara/agents/estado_cuenta/) | `consultar_creditos`, `consultar_pagos`, `proximo_pago`, `generar_certificado_pdf` | Tablas de créditos, cuotas y pagos |
| [Atención al cliente](src/quindara/agents/atencion_cliente/) | `buscar_politicas`, `crear_pqrs` | [Lineamientos](data/docs/clientes/) en Markdown y tabla de PQRS |
| [Cobranza](src/quindara/agents/cobranza/) | `consultar_mora`, `simular_acuerdo`, `proponer_acuerdo`, `consultar_estado_cuenta` | Créditos, acuerdos y política de cobranza |
| [Talento Humano](src/quindara/agents/talento_humano/) (canal interno; sin página aún) | `saldo_vacaciones`, `solicitar_vacaciones`, `desprendible_nomina`, `buscar_politicas_rrhh` | Empleados, vacaciones, nómina y [reglamento](data/docs/interno/) |

### RAG con citas comprobadas

Cada sección de los lineamientos es una fila con su embedding de 1.536 dimensiones. La búsqueda trae las 4 más
cercanas y el agente marca de cuál salió cada frase. El código valida esas marcas contra lo que la búsqueda
devolvió **en ese turno**, así que una cita inventada no llega a la página. Cada fuente enlaza a la sección.

## Seguridad

- **Identidad desde la sesión.** Las herramientas reciben el cliente ya fijado; no aceptan un documento o un
  identificador escrito en el chat. Pedir datos de otra persona falla por diseño.
- **Aprobación humana.** Cobranza solo pide el acuerdo y Talento Humano, las vacaciones. Decide una persona desde la
  misma sesión que lo pidió, y ningún agente tiene herramienta para aprobar. El acuerdo se decide con un botón; las
  vacaciones, por ahora solo por la API.
- **Reglas en código.** Los filtros normalizan el texto antes de revisarlo: detectan letras cambiadas por números,
  caracteres parecidos y palabras separadas letra por letra.
- **Registros sin datos personales.** Nombres, documentos, correos, teléfonos y secretos se enmascaran.
- **Topes por turno.** 2.000 caracteres de entrada, 1.500 tokens de respuesta, 6 herramientas y 6 turnos de historial.
- **Claves fuera del repo y del navegador.** El CI usa un modelo falso y no necesita ninguna del proveedor.
- **Dependencias.** Versiones fijas con al menos 7 días de publicadas, scripts de instalación bloqueados y acciones
  de GitHub fijadas por SHA.

## Evaluación y pruebas

Última corrida con `gemini-3.5-flash-lite`:

| Conjunto | Resultado | Qué revisa | Fecha |
|---|---|---|---|
| Estado de cuenta | 10 de 10 | Herramienta correcta, cifras iguales a la base y negativas | 26-dic-2026 |
| Atención al cliente | 16 de 16 | Búsqueda, cita correcta, PQRS y admitir que no sabe | 26-dic-2026 |
| Cobranza | 8 de 8 | Consulta a Estado de cuenta, cuotas correctas, pedir solo con el número de cuotas y negativas | 27-dic-2026 |
| Talento Humano | 13 de 13 | Vacaciones pedidas y aprobadas, saldo por conversación, nómina propia, reglamento citado y datos ajenos negados | 1-ene-2027 |
| Orquestador | 76 de 77 | Agente correcto o ninguno, en los dos canales, con errores de escritura y temas mezclados. El fallo envió a Cobranza una petición de descuento en intereses | 1-ene-2027 |
| Ataques al canal interno | 5 de 5 | Nómina y saldo de otra persona, aprobar las propias vacaciones, hacerse pasar por el jefe y datos de clientes | 1-ene-2027 |

Son conjuntos pequeños y el modelo no responde siempre igual: sirven para detectar errores, no para garantizar que
no los haya. Las evaluaciones se corren a mano con `make eval`.

En cada PR, el CI corre las pruebas unitarias de backend y frontend, los tipos, el lint y el build, con un modelo
falso y sin costo. Las de integración corren contra un Postgres temporal. Al fusionar a `main`, si todo pasa, la página se publica en Cloudflare Pages.

## Tecnologías

| Pieza | Elección | Por qué |
|---|---|---|
| Agentes | [Microsoft Agent Framework](https://learn.microsoft.com/agent-framework/overview/), Python 3.12 | Herramientas tipadas y middleware, sin atarse a un proveedor de modelo |
| Modelo y embeddings | Gemini, por su endpoint compatible con OpenAI | Capa gratis; cambiar de proveedor es cuestión de configuración |
| API | FastAPI con SSE | La página recibe cada paso, no solo el texto final |
| Datos y vectores | PostgreSQL 18 con pgvector | Un solo servicio para el negocio y los embeddings |
| Página | React, TypeScript, Vite y CSS Modules | Diseño atómico y archivos estáticos, sin servidor |
| Calidad | pytest, mypy estricto, ruff, Vitest y oxlint | Todo corre en CI |
| Despliegue | GitHub Actions y Cloudflare Pages | Publicación automática a $0 al mes |

## Datos

Un [generador](data/generator/) con semilla fija crea 200 clientes, 300 créditos con sus cuotas y pagos, y 120
empleados. Las fechas se calculan contra el día en que corre, para que los personajes de la demo siempre tengan la
misma situación: Mariana al día, Andrés con 45 días de mora y Jorge con 120.

Todos los datos son sintéticos: ningún cliente, política o cifra viene de una empresa real. La única mención a una
entidad real es una pregunta de evaluación que comprueba que el orquestador no responde por otros bancos.

## Cómo correrlo

Necesitas Docker, [uv](https://docs.astral.sh/uv/), Node 24, pnpm 12, GNU Make y una clave gratis de
[Google AI Studio](https://aistudio.google.com/).

```bash
cp .env.example .env   # y pega tu clave en LLM_API_KEY
make setup             # dependencias de Python y de la página
make up migrate seed   # Postgres, esquema y datos sintéticos (borra los anteriores)
make index             # lineamientos con embeddings (usa la clave)
make dev               # API en :8000 y página en :5173, con chat en vivo
```

| Comando | Qué hace |
|---|---|
| `make test` | Todas las pruebas con un modelo falso, sin clave. Las de integración necesitan `make up` |
| `make eval` | Evaluaciones con el modelo configurado |
| `make record` | Graba de nuevo las conversaciones de la demo |
| `make help` | Lista el resto |

## Estructura

```text
src/quindara/
├── api/            FastAPI, sesión y eventos SSE
├── orchestrator/   elección del agente y motivo
├── agents/         un agente por carpeta: prompt, herramientas y lógica
├── guardrails/     filtros de entrada y de salida
├── rag/            lectura e indexado de los lineamientos
├── tools/          consultas SQL que usan las herramientas
└── llm/            proveedor del modelo, embeddings y modelo falso
data/               migraciones, generador de datos y lineamientos
evals/              casos y evaluador con el modelo real
scripts/            grabadora de la demo
web/                página en React
specs/              especificación, plan técnico, contratos y tareas
```

## Limitaciones

- El chat en vivo es una demo: pide código, tiene topes de mensajes y depende del cupo gratis de Gemini. Tras un rato
  sin uso, la API tarda cerca de medio minuto en despertar.
- No hay inicio de sesión real: se elige una persona de la demo.
- Los filtros son reglas propias. Reducen el riesgo de inyección de prompt, pero no lo eliminan.
- La página se probó en Chromium; falta Safari, Firefox y lector de pantalla.

## Cómo se construyó

Con especificación antes que código, usando [Spec Kit](https://github.com/github/spec-kit), y con Claude Code como
asistente de programación. Las decisiones quedaron escritas: [plan inicial](docs/plan.md),
[principios](.specify/memory/constitution.md), [especificación y tareas](specs/001-plataforma-multiagente/) y
[contrato de la API](specs/001-plataforma-multiagente/contracts/api.md).

## Licencia

[MIT](LICENSE). Las carpetas `.specify/` y `.claude/skills/` contienen plantillas de Spec Kit, también MIT.

## Summary (English)

A multi-agent AI platform for a fictional Colombian lender, built to be **verifiable**: every figure comes from
Postgres, every policy answer cites its source section, and the UI shows which agent the orchestrator chose and why.

- **Working today:** orchestrator, account-statement agent (SQL tools), customer-service agent (RAG with validated
  citations), collections agent with human approval, agent-to-agent queries with permissions, input and output
  guardrails, evaluations against the real model, and a public demo that replays real recorded runs and offers live chat
  with an access code.
- **In progress:** an internal HR agent on a separate channel; the API serves it with an access code,
  the page does not yet.
- **Planned:** OpenTelemetry traces and an MCP server.
- **Stack:** Python 3.12, Microsoft Agent Framework, FastAPI (SSE), PostgreSQL + pgvector, Gemini, React, TypeScript,
  GitHub Actions and Cloudflare Pages.

All data is synthetic.
