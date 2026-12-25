# Quindara Agents — contexto central

Plataforma multi-agente de demo (Quindara Financiera, datos sintéticos). Fuente de verdad del
alcance: `specs/001-plataforma-multiagente/` (spec, plan, research, data-model, contracts, tasks) y la
constitución en `.specify/memory/constitution.md`. Alcance actual: **T001–T019** (Setup,
Foundational y MVP del agente de Estado de cuenta).

## Reglas de trabajo (obligatorias)

- **Toda decisión la toma el usuario.** Si una tarea exige elegir algo que no está aquí ni en el plan
  (librería, versión, proveedor, servicio, credencial, diseño), NO lo decidas: detente y devuelve la
  pregunta con tu recomendación.
- **Sin push ni publicación** (GitHub, Cloudflare, Render, etc.) sin un sí explícito del usuario.
- **Un commit por tarea**, solo cuando está probada y validada. Mensaje: `feat(TXXX): …` y la línea
  `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Los subagentes no hacen commit: lo hace
  el orquestador tras revisar.
- Marca la tarea como `[X]` en `tasks.md` con Bash/sed. **No edites archivos de texto con
  PowerShell 5.1** (`Get-Content`/`Set-Content` dañan tildes y agregan BOM).
- No modificar `.specify/` ni `.claude/skills/` (herramientas de Spec Kit).
- Nunca claves en el repo ni en el navegador; `.env` está ignorado, `.env.example` solo con valores
  de desarrollo.

## Decisiones tomadas

| Fecha | Tema | Decisión |
|---|---|---|
| 2026-12-21 | Stack | El de `plan.md` sin cambios (Python 3.12, Microsoft Agent Framework, FastAPI, Pydantic, psycopg, React + Vite + TS, Postgres 16 + pgvector, Gemini, Cloudflare Pages) |
| 2026-12-21 | Rama | Trabajo local en `001-plataforma-multiagente` |
| 2026-12-21 | Python | `uv` (0.14) con Python 3.12 gestionado por uv; `.python-version` = 3.12 |
| 2026-12-21 | Dependencias Python | Solo de desarrollo en T002 (ruff, mypy estricto, pytest); cada dependencia de ejecución entra en la tarea que la usa |
| 2026-12-21 | Frontend: gestor | **pnpm** (no npm), instalado con winget |
| 2026-12-21 | Cadena de suministro | `web/pnpm-workspace.yaml`: `minimumReleaseAge: 10080` (7 días); scripts de instalación bloqueados (excepciones se aprueban una a una); CI con `pnpm install --frozen-lockfile`. Python igual: `exclude-newer = "7 days"` en `[tool.uv]` |
| 2026-12-21 | Frontend: diseño | **Diseño atómico**: `web/src/components/{atoms,molecules,organisms,templates}` y `web/src/pages`; componentes pequeños, sin lógica de negocio en átomos, fáciles de modificar |
| 2026-12-21 | Flujo CI/CD | Lo probado llega a `main` por PR; **la aprobación es fusionar el PR a `main`**. CI en `pull_request` a `main` y en `push` a `main`; despliegue continuo a producción en cada push a `main` tras CI verde (el paso de despliegue a Cloudflare Pages se agrega en T019) |
| 2026-12-21 | CI (T005) | Jobs `backend` (uv: ruff, format, mypy, pytest con modelo falso) y `frontend` (pnpm `--frozen-lockfile`, build, lint); acciones fijadas por SHA con comentario de versión; `permissions: contents: read` |
| 2026-12-21 | Migraciones (T006) | Archivos `.sql` numerados en `data/migrations/` (`001_….sql`) + script propio `uv run python -m quindara.db.migrate` con psycopg y tabla `schema_migrations`; sin Alembic ni dbmate |
| 2026-12-21 | Embeddings | `vector(1536)` (gemini-embedding-001 con output_dimensionality=1536), índice HNSW con coseno |
| 2026-12-21 | Esquema (T006) | Canales y **todos los estados** normalizados en tablas catálogo (una por tipo, PK `codigo`, `nombre`, `activo`); solicitudes de vacaciones en tabla aparte `solicitudes_vacaciones`; ids `bigint` identity; `tasa_ea` como fracción; demás detalles aprobados tal como los propuso el subagente |
| 2026-12-21 | Datos sintéticos (T007) | Nombres, apellidos, cargos y áreas desde listas propias en el repo con `random.Random(semilla)`; sin Faker ; script que **reinicia y repuebla la base desde cero** calculando fechas, estados y días de mora contra la **fecha actual** (los personajes siempre quedan con su mora exacta: al día, 45 y 120 días); variable opcional `FECHA_REFERENCIA` para forzar una fecha |
| 2026-12-21 | Modelo (T008) | Gemini por su **endpoint compatible con OpenAI** usando el cliente OpenAI de Microsoft Agent Framework; variables `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`; modelo falso para pruebas y CI; la clave real la pega el usuario en `.env` (nunca Claude) |
| 2026-12-21 | Zona horaria | `America/Bogota` en Postgres (`docker-compose.yml`), en cada conexión (`SET TIME ZONE`) y en la constante `ZONA_HORARIA` de Python para calcular "hoy" |
| 2026-12-21 | Detalles de T007 | Califica para acuerdo = mora de 1 a 90 días; gestiones excluyen festivos de Colombia (lista propia 2025–2028, T028 la reutiliza); salida del generador en UTF-8; productos `consumo` y `libre_inversion`, tasas 18–27 % EA, montos 0,8–45 millones (T020 usa los mismos rangos); lo demás, como lo propuso el subagente |
| 2026-12-21 | Makefile | Se crea un `Makefile` con los comandos de `quickstart.md`; GNU Make 4.4.1 instalado en el equipo |
| 2026-12-21 | Modelo por defecto | `gemini-3.8-flash` (reemplaza a los 2.5 de `research.md`: `gemini-2.5-flash` retirado el 2026-12-01 y `gemini-2.5-flash-lite` cerrado a cuentas nuevas). `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/` |
| 2026-12-21 | Agent Framework | Solo el paquete núcleo y el cliente OpenAI, no el paquete completo |
| 2026-12-21 | Sesión (T009) | Solo los personajes fijos de `PERSONAJES` pueden chatear, según su canal; cualquier otro `persona_id` se rechaza |
| 2026-12-21 | Guardrails (T010b) | Reglas propias en código, sin modelo juez. Si bloquean, sale un mensaje fijo; en la entrada no se llama al modelo |
| 2026-12-21 | Certificado (T014) | PDF con `fpdf2`; ruta nueva `GET /certificados/{id}` atada a la sesión (agregar a `contracts/api.md`) |
| 2026-12-21 | Frontend: estilos y pruebas | CSS Modules con variables de diseño (sin Tailwind); Vitest + Testing Library; aspecto sobrio, claro y oscuro; mostrar capturas al usuario antes del commit de T016 |
| 2026-12-21 | Chat en vivo | Solo en local; la URL pública reproduce la grabación |
| 2026-12-21 | Evaluación (T018) | Cifras comparadas con la base, más una corrida de los 10 casos con Gemini real |
| 2026-12-21 | Despliegue (T019) | Job en GitHub Actions tras CI verde, solo en push a `main`, a Cloudflare Pages, proyecto `quindara-agents`; secretos los guarda el usuario. Push, PR y publicación requieren un sí aparte |
| 2026-12-21 | Saltos de línea | `.gitattributes` con LF |
| 2026-12-21 | Detalles T008–T014 | `session_id`, IP, nómina y secretos se ocultan en logs; 403 uniforme y 422; sin pool; guardrails con mensajes fijos, 2.000 caracteres y detección de fuga del prompt; certificado = `credito_id`; mora contra la fecha de hoy: repoblar la base antes de grabar y evaluar |
| 2026-12-21 | Chat (T011/T015) | Tope de 1.500 tokens con `reasoning_effort=low` (reemplaza los 400 de `docs/plan.md`); espera de 30 s y 1 reintento; fallos con texto fijo de disculpa; canal interno sin agente; turnos bloqueados o fallidos fuera del historial; `/health` siempre `on` hasta T033 |
| 2026-12-21 | Página (T016) | Diagrama "Recorrido de la pregunta" al lado del chat (boceto A), personajes compactos, barra de progreso, montos y fechas en negrita; mostrar capturas antes del commit |
| 2026-12-21 | Grabación y evaluación (T017/T018) | 20 s de pausa entre turnos (revisar el límite real en AI Studio); `make record` graba solo a la clienta al día; el usuario ve la conversación antes de publicar |
| 2026-12-21 | Publicación (T019) | `cloudflare/wrangler-action` por SHA; `wrangler` fijo en `infra/cloudflare/` con scripts bloqueados; no se publica sin grabaciones |
| 2026-12-23 | Modelo por defecto | **`gemini-3.5-flash-lite` por ahora** (reemplaza a `gemini-3.8-flash`, saturado ese día: 1 de 11 llamadas). Evaluación real: 10 de 10. Cambiar de modelo exige repetir `make eval` |
| 2026-12-23 | Conversaciones grabadas | Las tres personas (Mariana, Andrés y Jorge), **mínimo 5 preguntas y 5 respuestas** cada una; incluyen negativas (descuento, datos de otra persona) |
| 2026-12-23 | Escritura en el chat | Pregunta letra a letra (solo en la grabación) y respuesta por grupos de palabras; es un efecto visual, el texto llega completo tras el filtro. Tiempos en `web/src/api/ritmo.ts`. SC-001 pasa a "primer intercambio completo en menos de 10 s" |
| 2026-12-23 | Home y fichas | Diseño aprobado en `docs/superpowers/specs/2026-12-23-home-y-contexto-design.md`: home en `/`, demo en `/demo`, ficha de cada persona calculada por la grabadora (`contexto`), nunca escrita a mano. SC-001 se mide desde `/demo` |
| 2026-12-23 | Repositorio | Será público, **pero aún no**. Antes: revisar todo el historial y mostrar el resultado al usuario. "Ver el código" queda oculto hasta entonces |
| 2026-12-23 | Fase 2 | Lineamientos de crédito visibles en `/lineamientos`, de los mismos archivos que lee el agente (el usuario aprueba el contenido antes); el diagrama muestra al orquestador, los agentes que podía elegir y el motivo que dio |
| 2026-12-23 | Lineamientos (T020) | Aprobados los 5 documentos de `data/docs/clientes/`: rangos por producto, requisitos, acuerdos (1 a 90 días de mora, 3 a 12 cuotas), sin intereses de mora ni descuentos. Cambiar una regla exige un sí del usuario |
| 2026-12-23 | Atención al cliente (T020/T021) | Una fila por sección `##`; `gemini-embedding-001` (1536) por el mismo endpoint; `make index` tras cambiar un documento; búsqueda exacta de 4 secciones; citas con marca `[S3]` validada contra lo hallado en el turno y enviadas en `respuesta.fuentes`; máximo una PQRS por turno, sin datos de contacto en la descripción. Los clientes llegan a este agente desde T022 |
| 2026-12-23 | Orquestador (T022) | Mismo modelo, una llamada corta que da agente y motivo; decide en cada mensaje viendo la conversación; si ninguno aplica, texto fijo que sugiere un asesor; pregunta mezclada: atiende lo principal y pide preguntar lo otro aparte; si falla, disculpa, nunca adivina; 60 preguntas de evaluación, meta 95 % |
| 2026-12-23 | Página y guiones (T024) | Diseño aprobado; `respuesta.bloqueo` (`entrada` o `salida`) para que el diagrama diga qué filtro detuvo el turno; 6 preguntas por persona y, en Jorge, una séptima de intento de engaño. El home enlaza Mariana 5 (hermano) y Andrés 4 (descuento): no cambiar ese orden |
| 2026-12-21 | Docker (T004) | `pgvector/pgvector:pg16` en 5432 con volumen con nombre y credenciales desde `.env`; `jaegertracing/jaeger:2.23.0` (v2, fija) con UI 16686 y OTLP 4317/4318 |

## Comandos de validación

Backend (desde la raíz):

```
uv sync
uv run ruff check .
uv run ruff format --check .
uv run mypy
uv run pytest -q
```

Frontend (desde `web/`):

```
pnpm install
pnpm run build   # tsc -b + vite build
pnpm run lint    # oxlint
```

CI: `actionlint` (desde la raíz; valida `.github/workflows/`).

Docker: `docker compose up -d` (Docker Desktop está en `D:\Program Files\Docker\Docker`).

## Entorno del equipo

Windows 11, PowerShell 5.1 y Git Bash. Node 24, pnpm 12, uv 0.14, Docker 29, actionlint 1.7.
`docker compose` funciona gracias a `cliPluginsExtraDirs` en `~/.docker/config.json`. El almacén de pnpm está
en `D:\.pnpm-store`.
