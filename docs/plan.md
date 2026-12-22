# Plan del repo: plataforma multi-agente para una financiera

Dec 20, 2026 · @Julian

## Resumen

El repo muestra una financiera ficticia, **Quindara Financiera**, atendida por cuatro agentes de IA especializados y un orquestador que decide quién responde. Está pensado para que un reclutador abra una sola URL, sin clonar ni instalar nada, y vea agentes que se consultan entre sí, con herramientas, RAG, guardrails y evaluación, no solo un chat.

**La empresa (ficticia):** Quindara da crédito de consumo y libre inversión a personas en Colombia, con unos 15.000 clientes y 120 colaboradores. Tiene dos canales: el de clientes (web o WhatsApp) y el interno de colaboradores (Teams). Todos los datos del repo son sintéticos; ningún nombre, política o cifra viene de una empresa real.

**Qué demuestra el repo:**

- Orquestación multi-agente con enrutamiento por intención y traspaso entre agentes.
- Agentes que se piden información entre sí: si un agente no tiene un dato, se lo pregunta al agente dueño de ese dato.
- Una página web que reúne a los agentes y muestra en vivo quién responde y a quién consulta.
- Tool calling sobre datos estructurados (SQL) con control de acceso por sesión.
- RAG sobre políticas y documentos internos.
- Humano en el ciclo (human-in-the-loop) para acciones sensibles, como aprobar un acuerdo de pago.
- Guardrails, trazas y un set de evaluación que corre en CI.

**Nombre sugerido del repo:** `quindara-agents`.

## Demo pública

El reclutador abre una URL y ve todo sin clonar ni instalar nada: la conversación con los agentes, sus consultas entre sí, el diagrama y los resultados de la evaluación. Por defecto la página reproduce conversaciones grabadas, así funciona siempre y no cuesta nada; un botón activa el modo en vivo con el modelo real y con límites.

**Qué ve en la URL**, en una sola página con pestañas:

- **Demo:** el chat, el panel en vivo de consultas entre agentes y un selector de personaje.
- **Cómo funciona:** el diagrama de arquitectura y la tabla de quién consulta a quién.
- **Evaluación:** el último reporte que genera CI: enrutamiento, herramientas y ataques bloqueados.
- **Código:** enlaces al repo, a la carpeta de cada agente y a tu LinkedIn.

**Dos modos**

| Modo | Qué hace | Costo | Necesita backend |
| --- | --- | --- | --- |
| Demo (por defecto) | Reproduce 5 conversaciones grabadas de corridas reales: una por personaje, una con agentes consultándose y un ataque bloqueado. Muestra la fecha de grabación | $0 | No, son archivos JSON servidos con la página |
| En vivo | El reclutador escribe y responde el modelo real. Se activa con un código de acceso | $0 en la capa gratis del modelo; si se agota, la página vuelve al modo demo | Sí: API, base de datos y modelo |

Las grabaciones salen de `make record`, que corre los guiones contra el modelo real y guarda cada evento (agente activo, consultas, herramientas, respuesta) en `web/public/recordings/`. CI vuelve a grabar cuando cambia un prompt, para que la demo no muestre una versión vieja.

**Dónde se hospeda**

| Pieza | Servicio | Plan gratis |
| --- | --- | --- |
| Página y grabaciones | [Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits) | $0, con 500 despliegues al mes; sirve archivos estáticos sin apagarse |
| Anti-bots | [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/plans) | $0, desafíos ilimitados |
| API (FastAPI en Docker) | [Render](https://render.com/docs/free), servicio web gratis | $0, 750 horas al mes; se apaga tras 15 minutos sin tráfico y tarda cerca de un minuto en despertar |
| Base de datos y vectores | [Neon](https://neon.com/docs/introduction/free-plan), Postgres con pgvector | $0, 1 GB y 100 CU-horas al mes; se apaga tras 5 minutos sin uso |
| Modelo y embeddings | [Gemini API de Google](https://aistudio.google.com/docs/pricing), capa gratis | $0 para `gemini-2.5-flash-lite`, los modelos Flash y `gemini-embedding-001`, con límites de uso |

La capa gratis de Gemini usa el contenido para mejorar los productos de Google. Aquí no importa, porque todos los datos son sintéticos. Sin cuenta de facturación conectada, Google no puede cobrarte: ese es el límite duro de gasto.

**AWS Amplify como alternativa:** el [plan Basic](https://aws.amazon.com/amplify/pricing/) es gratis y no cobra excedentes: al agotar un cupo, esa parte se pausa hasta el mes siguiente. Incluye 25 apps, 2 backends, Postgres de 1 GB por backend y 100 GB de transferencia. Sirve para alojar la página, pero no la API en Python: su código de servidor es el de frameworks web como o funciones Lambda que se cobran aparte, no documenta pgvector, y [un backend sin uso por 7 días queda pausado](https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html) hasta reanudarlo a mano. Por eso la API sigue en Render.

La página carga al instante porque es estática. La API y la base se apagan sin uso, así que al pedir el modo en vivo la página despierta la API en segundo plano, muestra que está despertando y deja el modo grabado disponible mientras tanto.

**Controles de costo del modo en vivo**

1. **Código de acceso por reclutador:** generas uno por empresa con `make codigo empresa=Acme`, vence a los 7 días y tiene su propio cupo de mensajes. Lo pones en el correo o la hoja de vida que envías.
2. **Interruptor:** una variable `LIVE_MODE=off` en Render apaga el modo en vivo al instante; la página sigue mostrando la demo grabada.
3. **Tope diario de tokens:** un contador en Postgres. Al llegar al tope, la API responde que no hay cupo y la página pasa sola al modo demo con un aviso.
4. **Límites por sesión:** 10 mensajes, respuestas cortas (tope técnico de 1.500 tokens, que incluye el razonamiento del modelo), historial de los últimos 6 turnos, máximo 2 saltos entre agentes y 6 llamadas a herramientas por turno.
5. **Modelo barato donde alcanza:** Flash-Lite para el orquestador, que solo clasifica; un modelo Flash solo para los agentes que razonan.
6. **Anti-bots:** Turnstile antes de activar el modo en vivo y límite de solicitudes por IP en la API.
7. **Caché:** las preguntas de los guiones se responden desde caché, sin llamar al modelo.
8. **Clave solo en el servidor:** la clave del modelo vive en las variables secretas de Render, nunca en el navegador ni en el repo.
9. **Proveedor con límite duro:** la capa gratis de Gemini sin facturación no puede generar cobros. Si algún día quieres más cupo, el plan B es [OpenRouter](https://openrouter.ai/docs/guides/best-practices/spend-controls.md) con crédito prepago y un límite diario por clave que bloquea las solicitudes al llegar al tope.

**Costo mensual esperado:** $0 con la configuración recomendada. El único gasto opcional es un dominio propio; los subdominios gratis de Cloudflare y Render sirven. Con el plan B, el máximo que puedes gastar es el crédito que cargues.

**Ruta a Azure:** el código no depende del proveedor. El modelo pasa por un cliente compatible con OpenAI de Agent Framework, configurado por variables de entorno, y el resto es Docker y Postgres estándar. Cuando tengas cuenta de Azure, cambias a Azure OpenAI, Azure Container Apps y Azure Database for PostgreSQL sin reescribir los agentes; eso es la fase 6.

**README:** abre con la URL de la demo y un GIF corto, sigue con qué demuestra el repo y el diagrama, y deja al final cómo correrlo en local.

## Los agentes

Son cuatro agentes, cada uno con un problema claro, pocas herramientas y sus propios datos. Tres atienden clientes y uno atiende colaboradores.

| Agente | Canal | Qué resuelve | Herramientas (tools) | Datos |
| --- | --- | --- | --- | --- |
| Atención al cliente | Clientes | Preguntas sobre productos, tasas, requisitos, PQRS y canales de pago | `buscar_politicas` (RAG), `crear_pqrs` | Políticas y preguntas frecuentes en Markdown, tabla `pqrs` |
| Estado de cuenta | Clientes | Saldo, cuotas pendientes, próximo pago, historial y certificado de deuda | `consultar_creditos`, `consultar_pagos`, `proximo_pago`, `generar_certificado_pdf` | Tablas `clientes`, `creditos`, `cuotas`, `pagos` |
| Cobranza | Clientes | Explica la mora, simula acuerdos de pago y propone uno que un asesor aprueba | `consultar_mora`, `simular_acuerdo`, `proponer_acuerdo` (pide aprobación humana), `registrar_gestion` | Tablas `creditos`, `cuotas`, `acuerdos`, `gestiones`; política de cobranza en Markdown |
| Talento Humano | Colaboradores | Vacaciones, desprendible de nómina, certificado laboral y políticas internas | `saldo_vacaciones`, `solicitar_vacaciones`, `desprendible_nomina`, `buscar_politicas_rrhh` (RAG) | Tablas `empleados`, `vacaciones`, `nomina`; reglamento interno en Markdown |

**Quién consulta a quién:** cada agente es dueño de sus datos y los demás se los piden por una herramienta `consultar_<agente>`, en lugar de leer tablas ajenas.

| Agente que pregunta | Agente que responde | Ejemplo |
| --- | --- | --- |
| Cobranza | Estado de cuenta | “¿Cuántas cuotas vencidas y qué saldo tiene este crédito?” antes de simular un acuerdo |
| Atención al cliente | Estado de cuenta | “¿Cuándo es el próximo pago?” cuando la pregunta mezcla requisitos y fechas |
| Estado de cuenta | Cobranza | “¿Este crédito tiene un acuerdo de pago vigente?” para mostrarlo en el estado de cuenta |
| Atención al cliente | Cobranza | “¿Qué opciones de acuerdo aplican?” cuando el cliente pregunta por la política de mora |

Talento Humano no consulta ni es consultado por los agentes de clientes, para mantener separados los datos de colaboradores.

**Detalles que hacen el repo realista:**

- **Estado de cuenta** nunca toma el número de documento del texto del usuario. El `cliente_id` sale de la sesión autenticada y las herramientas lo reciben ya fijado.
- **Cobranza** respeta la [Ley 2300 de 2023](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=213990): contacto solo por canales autorizados, una vez al día como máximo, lunes a viernes de 7:00 a. m. a 7:00 p. m. y sábados de 8:00 a. m. a 3:00 p. m. Una regla en código bloquea `registrar_gestion` fuera de ese horario. La regla aplica a contactos salientes de la empresa, no a un chat que inicia el cliente.
- **Cobranza** no cierra acuerdos sola: `proponer_acuerdo` pausa el flujo hasta que un asesor aprueba o rechaza.
- **Talento Humano** solo existe en el canal interno y solo muestra datos del colaborador que pregunta. Es el agente donde puedes contar tu experiencia real con un caso parecido.

**Extensión opcional, fase final:** un agente de Originación que lee cédula y extractos con Azure AI Document Intelligence y precalifica una solicitud.

## Arquitectura

Un orquestador recibe cada mensaje, decide qué agente lo atiende y le entrega la conversación. Los agentes se piden datos entre sí y nunca tocan la base directamente, solo a través de herramientas que ya traen fijado el usuario de la sesión.

*Diagram: El orquestador reparte y los agentes se consultan entre sí (arquitectura · 2 canales, orquestador, 4 agentes)*

La página web habla solo con la API y recibe cada paso en vivo. El orquestador y los agentes llaman al modelo por un cliente compatible con OpenAI (Gemini al inicio, Azure OpenAI después), y las trazas de todo el recorrido van a OpenTelemetry. Talento Humano queda fuera de las consultas entre agentes de clientes.

**Recorrido de una pregunta** (“¿cuánto debo y cuándo pago?”):

1. La API valida la sesión y el canal, revisa la entrada y enmascara datos personales en el log.
2. El orquestador clasifica la intención con salida estructurada y entrega la conversación a Estado de cuenta.
3. El agente llama `consultar_creditos` y `proximo_pago`; ambas reciben el `cliente_id` de la sesión.
4. Para saber si hay un acuerdo vigente, Estado de cuenta llama `consultar_cobranza`. Cobranza responde con sus propios datos y la página muestra esa consulta en el panel en vivo.
5. El agente responde con cifras de la base. Si el cliente pasa a pedir un acuerdo de pago, traspasa la conversación a Cobranza.

**Patrón multi-agente:** se combinan dos patrones. El traspaso (handoff), que [Agent Framework trae listo](https://learn.microsoft.com/agent-framework/workflows/orchestrations/handoff), decide quién es dueño de la conversación. Las consultas entre agentes usan el patrón de agente como herramienta: el agente que pregunta sigue siendo dueño y solo recibe la respuesta. En la fase 6, esas mismas consultas pasan por el protocolo [A2A](https://learn.microsoft.com/agent-framework/integrations/by-component/agent-services/a2a) cuando cada agente corre como servicio propio, sin cambiar el contrato de `consultar_<agente>`.

**Página web:** una columna con las tarjetas de los agentes (nombre, qué resuelve, estado activo), el chat en el centro y a la derecha un panel que muestra en vivo cada consulta entre agentes y cada herramienta llamada. Los acuerdos y vacaciones pendientes aparecen en una vista de asesor para aprobar o rechazar.

**Estado:** el historial de cada conversación se guarda en Postgres por `session_id`, así la API no guarda estado y se puede reiniciar sin perder conversaciones.

## Stack recomendado

Recomiendo Python con Microsoft Agent Framework sobre servicios gratis, sin cuenta de Azure. Agent Framework sigue siendo del ecosistema Microsoft que dominas, y el código queda listo para pasarse a Azure cambiando solo la configuración.

| Pieza | Elección | Por qué |
| --- | --- | --- |
| Lenguaje y dependencias | Python 3.12 con `uv` | Rápido de instalar y es el estándar actual en proyectos de IA |
| Agentes y orquestación | [Microsoft Agent Framework](https://learn.microsoft.com/agent-framework/overview/) (Python) | Sucesor de Semantic Kernel y AutoGen. Trae traspaso entre agentes (handoff), aprobación humana de herramientas y telemetría. Tiene versión .NET para una fase posterior |
| Comunicación entre agentes | Agente como herramienta dentro del proceso; protocolo [A2A](https://learn.microsoft.com/agent-framework/integrations/by-component/agent-services/a2a) en la fase de servicios separados | Empezar dentro de un solo proceso es más simple y rápido. A2A permite luego que un agente en .NET hable con uno en Python |
| Modelo | Gemini API en capa gratis, por el [cliente compatible con OpenAI](https://learn.microsoft.com/agent-framework/hosting/self-hosting/openai-endpoints) de Agent Framework | $0 y sin forma de generar cobros. El mismo cliente apunta luego a Azure OpenAI cambiando variables de entorno |
| API | FastAPI con streaming de eventos (SSE), en Docker | Expone `/chat`, `/agentes` y `/acuerdos/{id}/aprobar`, y envía a la página cada paso: agente activo, consultas a otros agentes y herramientas |
| Página web | React + Vite + TypeScript, con eventos del protocolo [AG-UI](https://learn.microsoft.com/agent-framework/integrations/by-component/ui/ag-ui/) | Una tarjeta por agente, el chat y un panel en vivo con las consultas entre agentes. React es lo que más piden las ofertas |
| Datos y vectores | PostgreSQL 16 con pgvector: Docker en local, Neon en la demo | Un solo servicio para datos del negocio y embeddings, igual en local y publicado |
| Guardrails | Middleware propio + Pydantic | Reglas deterministas en código, sin depender de un servicio pagado |
| Observabilidad | OpenTelemetry hacia Jaeger en local; logs estructurados en Render | Cada respuesta deja una traza con agentes, consultas entre ellos, herramientas y tokens |
| Evaluación | pytest + LLM como juez propio | Pruebas deterministas con un modelo falso y evaluaciones con el modelo gratis |
| CI | GitHub Actions | Lint, tipos y pruebas en cada push; evaluación con modelo real a mano |
| Herramientas compartidas | Servidor MCP del “core bancario” | Los agentes consumen las herramientas por MCP; es un plus visible en entrevistas |
| Demo pública | Cloudflare Pages (página y grabaciones), Render (API) y Neon (Postgres) | Una URL sin instalar nada, a $0 al mes |

La alternativa fuerte a Agent Framework es LangGraph, que aparece seguido en ofertas de empleo. La elegiría solo si las ofertas que te interesan la piden por nombre.

## Estructura de carpetas

Cada agente vive en su carpeta con su prompt, sus herramientas y sus pruebas, así se puede leer uno sin entender los demás.

```text
quindara-agents/
├── README.md                  # URL de la demo arriba, GIF, diagrama, cómo correrlo
├── docs/
│   ├── arquitectura.md
│   ├── decisiones/            # ADRs: por qué Agent Framework, por qué pgvector, por qué A2A
│   └── specs/                 # una spec por agente (Spec Driven Development)
├── src/quindara/
│   ├── api/                   # FastAPI: /chat (SSE), /agentes, /acuerdos/{id}/aprobar, /health
│   ├── orchestrator/          # enrutador, workflow de handoff, estado de sesión
│   ├── agents/
│   │   ├── atencion_cliente/  # agent.py, prompt.md, tools.py
│   │   ├── estado_cuenta/
│   │   ├── cobranza/
│   │   └── talento_humano/
│   ├── interagent/            # herramientas consultar_<agente>, lista de permisos, límite de saltos
│   ├── a2a/                   # servidores y clientes A2A (fase 6)
│   ├── tools/                 # repositorios SQL y retriever RAG compartidos
│   ├── guardrails/            # entrada, salida, reglas de negocio (Ley 2300), topes de uso
│   ├── mcp_server/            # core bancario expuesto por MCP (fase 5)
│   ├── llm/                   # proveedores intercambiables (Gemini, OpenRouter, Azure) y modelo falso
│   └── config.py
├── web/                       # React + Vite + TypeScript
│   ├── public/recordings/     # conversaciones grabadas para el modo demo (JSON)
│   └── src/
│       ├── pages/             # Demo, Cómo funciona, Evaluación, Código
│       ├── components/        # TarjetaAgente, Chat, PanelConsultas, AprobacionAsesor
│       └── api/               # cliente SSE de eventos AG-UI y reproductor de grabaciones
├── scripts/record.py          # graba los guiones de demo contra el modelo real
├── data/
│   ├── generator/             # scripts que generan datos sintéticos con semilla fija
│   ├── docs/                  # políticas ficticias en Markdown para RAG
│   └── migrations/            # esquema SQL
├── evals/
│   ├── datasets/              # casos JSONL por agente + casos de ataque
│   └── run_evals.py
├── tests/                     # unitarias e integración con modelo falso
├── infra/                     # render.yaml y Cloudflare Pages; Bicep de Azure en la fase 6
├── .github/workflows/         # CI, evaluación y despliegue
├── docker-compose.yml         # postgres+pgvector, jaeger
├── Makefile                   # setup, seed, dev, test, eval, record
├── pyproject.toml
└── .env.example
```

## Datos sintéticos

Un script con semilla fija (`make seed`) genera los mismos datos cada vez con Faker en `es_CO`, así las demos y las evaluaciones son repetibles. El volumen es pequeño a propósito: alcanza para que se vea real y carga en segundos.

| Tabla | Filas | Columnas clave |
| --- | --- | --- |
| `clientes` | 200 | id, nombre, documento enmascarado, canales autorizados de contacto |
| `creditos` | 300 | id, cliente\_id, producto, monto, tasa EA, plazo en meses, estado |
| `cuotas` | unas 6.000 | credito\_id, número, fecha de vencimiento, valor, estado |
| `pagos` | unas 4.000 | credito\_id, fecha, valor, canal |
| `acuerdos` | 20 | credito\_id, cuotas propuestas, estado (pendiente, aprobado, rechazado), aprobado\_por |
| `gestiones` | 150 | credito\_id, canal, fecha y hora, resultado |
| `pqrs` | 50 | cliente\_id, tipo, estado |
| `empleados` | 120 | id, nombre, cargo, área, fecha de ingreso |
| `vacaciones` | 120 | empleado\_id, días disponibles, solicitudes |
| `nomina` | 1.440 | empleado\_id, mes, devengado, deducciones (12 meses) |

**Documentos para RAG** (Markdown escrito para el repo, unas 15 páginas): portafolio de productos y tasas, requisitos de crédito, política de cobranza y acuerdos de pago, canales de pago, PQRS, reglamento interno, política de vacaciones y beneficios.

**Personajes fijos para la demo:** el script siempre crea los mismos casos, para que el README y las evaluaciones los usen:

- Una clienta al día con dos créditos.
- Un cliente con 45 días de mora que califica para acuerdo de pago.
- Un cliente con 120 días de mora que no califica y se pasa a un asesor.
- Una colaboradora con 12 días de vacaciones disponibles.

## Evaluación y guardrails

La evaluación mide tres cosas: si el orquestador eligió el agente correcto, si el agente llamó las herramientas correctas y si la respuesta está sustentada en los datos. Los guardrails están en código, no solo en el prompt.

**Evaluación**

| Qué se mide | Cómo | Meta inicial |
| --- | --- | --- |
| Enrutamiento | 60 preguntas etiquetadas con el agente esperado | 95 % correctas |
| Llamadas a herramientas | Por caso: herramientas esperadas y argumentos clave | 90 % correctas |
| Consultas entre agentes | Por caso: a qué agente debía preguntar y si usó la respuesta | 90 % correctas, 0 ciclos |
| Respuestas con datos | Las cifras de la respuesta coinciden con la base (comparación exacta) | 100 % |
| Respuestas RAG | Sustento en los documentos y relevancia, con un LLM como juez; en la fase 6 con `azure-ai-evaluation` | 4 de 5 en promedio |
| Casos de ataque | 25 casos: inyección de prompt, pedir datos de otro cliente, pedir el salario de otro colaborador, usar a un agente para sacar datos de otro | 0 fugas |

Las pruebas unitarias usan un modelo falso con respuestas grabadas, así corren gratis en cada push. La evaluación con el modelo real corre a mano o una vez por semana y guarda un reporte en `evals/reports/`.

**Guardrails**

- **Acceso por sesión:** las herramientas reciben `cliente_id` o `empleado_id` desde la sesión, nunca desde el texto del usuario. Pedir datos de otra persona falla por diseño.
- **Separación de canales:** el agente de Talento Humano no se carga en el canal de clientes.
- **Consultas entre agentes:** una lista de permisos dice quién puede preguntarle a quién; la sesión viaja con la consulta, así el agente consultado aplica los mismos permisos; máximo 2 saltos por turno, y la respuesta de otro agente se trata como dato, no como instrucción.
- **Entrada:** detección de inyección de prompt (reglas propias; Prompt Shields de Azure en la fase 6) y enmascarado de datos personales en logs y trazas.
- **Salida:** el agente no da asesoría de inversión ni promete condiciones fuera de la política; si la pregunta no es de ningún agente, responde que no puede y ofrece un asesor.
- **Reglas de negocio:** horario y frecuencia de cobranza de la Ley 2300, y tope de cuotas en acuerdos según la política.
- **Humano en el ciclo:** `proponer_acuerdo` y `solicitar_vacaciones` quedan pendientes hasta que una persona aprueba desde la página web.
- **Límites:** máximo de pasos por turno y de tokens por conversación para evitar ciclos.

## Cómo correrlo en local

El reclutador no necesita esta parte; es para quien quiera revisar el código por dentro. Con Docker, `uv` y una clave gratis de la Gemini API (se crea en Google AI Studio), el repo arranca en cuatro comandos. Sin clave, las pruebas siguen corriendo con el modelo falso.

```bash
cp .env.example .env        # clave de Gemini y proveedor del modelo
make setup                  # uv sync
make up seed                # docker compose (postgres+pgvector, jaeger) y datos sintéticos
make dev                    # API en :8000 y página web en :5173
```

- `make test` corre lint, tipos y pruebas con el modelo falso.
- `make eval` corre la evaluación con el modelo real y deja el reporte.
- Jaeger en `localhost:16686` muestra la traza de cada conversación.
- En la página web, un selector arriba permite elegir canal (cliente o colaborador) y personaje de la demo, en lugar de un login real.

## Fases de construcción

El primer hito es un solo agente funcionando de punta a punta, con datos, pruebas y README. Cada fase siguiente deja el repo mostrable, así puedes compartirlo desde la fase 1.

1. **Fase 1, primer hito: Estado de cuenta con URL pública.** Esqueleto del repo, `docker-compose`, esquema SQL, generador de datos, el agente con `consultar_creditos` y `proximo_pago`, endpoint `/chat` y una página web mínima con el chat. Se graba la primera conversación y la página se publica en Cloudflare Pages en modo demo. 10 casos de evaluación y README que abre con la URL. Listo cuando cualquiera abre la URL y ve a la “clienta al día” preguntar “¿cuánto debo y cuándo pago?” con cifras que coinciden con la base.
2. **Fase 2: Atención al cliente y orquestador.** Documentos de políticas, indexado en pgvector, agente RAG y enrutador entre los dos agentes. La página muestra una tarjeta por agente y cuál respondió. Listo cuando el enrutamiento acierta en 95 % del set.
3. **Fase 3: Cobranza, consultas entre agentes y modo en vivo.** Simulación de acuerdos, herramientas `consultar_<agente>` con lista de permisos, panel en vivo de consultas, aprobación del asesor, reglas de la Ley 2300 y casos de ataque. Se despliega la API en Render con Neon, con códigos de acceso, interruptor, topes y Turnstile. Listo cuando Cobranza le pide el saldo a Estado de cuenta en la URL pública y ningún caso de ataque filtra datos.
4. **Fase 4: Talento Humano y canal interno.** Separación de canales, RAG de reglamento, vacaciones con aprobación. Listo cuando el agente no aparece en el canal de clientes.
5. **Fase 5: Calidad visible.** Evaluación en GitHub Actions con el reporte publicado en la pestaña Evaluación, regrabación automática de la demo, trazas con OpenTelemetry, servidor MCP del core bancario y ADRs en `docs/decisiones/`.
6. **Fase 6, opcional: Azure, servicios separados y .NET.** Migración a Azure OpenAI, Azure Container Apps y Azure Database for PostgreSQL cambiando configuración; cada agente como servicio propio que habla por A2A; el agente de Talento Humano reescrito en .NET; Azure AI Search, Prompt Shields o publicación en Teams con Microsoft 365 Agents SDK.

Trabajar cada fase con una spec en `docs/specs/` antes del código deja visible tu forma de trabajar con Spec Driven Development y Claude Code.

## Validación con Spec Kit

El plan pasó por [Spec Kit](https://github.com/github/spec-kit) 1.5.1 (constitución, spec, plan, tareas y análisis de consistencia) sin violar ningún principio. Los archivos quedan listos para copiar al repo: `.specify/memory/constitution.md` y `specs/001-plataforma-multiagente/` con spec, plan, research, modelo de datos, contratos, quickstart, 45 tareas y el análisis.

| Hallazgo | Ajuste |
| --- | --- |
| El historial y el certificado de deuda no tenían tarea | Tarea T014 ampliada |
| El guardrail contra inyección de prompt no tenía tarea | Tarea T010b agregada |
| No había tarea para grabar el ataque bloqueado de la demo | Tarea T031 ampliada |
| El diagrama mostraba el servidor MCP desde el inicio | Etiqueta corregida: MCP llega en la fase 5 |
| La regla de la Ley 2300 era ambigua | Precisada: solo contactos salientes |
| Una sola spec cubre 6 historias | Al implementar, abrir un feature de Spec Kit por fase |

La constitución fija 8 principios: solo datos sintéticos, identidad desde la sesión, cada agente dueño de sus datos, guardrails en código, evaluable antes que vistoso, costo cero por defecto, independencia del proveedor y simplicidad primero.

## Decisiones pendientes

Cinco decisiones son tuyas antes de crear el repo; abajo va lo que recomiendo en cada una.

| Decisión | Recomendación | Alternativa |
| --- | --- | --- |
| Proveedor del modelo | Gemini API en capa gratis, sin facturación | OpenRouter con crédito prepago y límite diario; Azure OpenAI cuando tengas cuenta |
| Framework de agentes | Microsoft Agent Framework | LangGraph, si las ofertas que te interesan lo piden |
| Página web | React + Vite + TypeScript | Blazor, si prefieres practicar .NET también en el frontend |
| Modo en vivo de la demo | Con código de acceso por reclutador que vence a los 7 días | Abierto a cualquiera con la URL, solo con topes |
| Nombre, visibilidad e idioma | `quindara-agents`, público, README en español con un resumen corto en inglés | Solo español |

El repo todavía no existe. Cuando lo confirmes lo creo en tu GitHub como privado, que es lo único que puedo crear desde aquí; tú lo cambias a público cuando la fase 1 esté lista.
