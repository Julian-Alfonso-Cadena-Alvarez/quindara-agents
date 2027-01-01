# Quindara Agents: contexto del proyecto

Plataforma multiagente de demo para una financiera ficticia, con datos sintéticos. El README explica el objetivo y
la arquitectura. El alcance detallado está en `specs/001-plataforma-multiagente/` (spec, plan, contratos y tareas) y
los principios en `.specify/memory/constitution.md`.

Construido: Estado de cuenta, Atención al cliente, orquestador, página, Cobranza (T025 a T031) y Talento Humano en la
API (T045 a T050); su parte de la página está pendiente (T051 a T053). Quien conversa aprueba, con la misma sesión, el
acuerdo como asesor y las vacaciones como jefe.

## Reglas

- Ninguna clave en el repo ni en el navegador. `.env` está ignorado; `.env.example` solo lleva valores de desarrollo.
- Solo datos sintéticos.
- La identidad sale de la sesión, nunca del texto del usuario ni del modelo.
- Las reglas de negocio y de seguridad van en código, no solo en el prompt.
- Ninguna cifra de una persona se escribe a mano en la página: sale de la base por la grabadora.
- No se modifica `.specify/` ni `.claude/skills/`: son de Spec Kit.
- Los cambios llegan a `main` por PR. **Fusionar a `main` publica la página.**
- Un commit por tarea validada (`feat(TXXX): …`) y la tarea marcada `[X]` en `tasks.md`.
- Texto en UTF-8 sin BOM y con saltos LF.

## Decisiones técnicas

### Backend

- **Python 3.12 con `uv`**, versión fija en `pyproject.toml`. De Agent Framework, solo el núcleo y el cliente OpenAI.
- **Modelo:** `gemini-3.5-flash-lite` por el endpoint compatible con OpenAI, con `LLM_BASE_URL`, `LLM_API_KEY` y
  `LLM_MODEL`. Cambiar de modelo exige repetir `make eval`. Las pruebas usan un modelo falso.
- **Topes:** 1.500 tokens por respuesta con `reasoning_effort=low`, 6 herramientas por turno, 6 turnos de historial,
  espera de 30 s y 1 reintento. Un fallo responde con un texto fijo de disculpa.
- **Orquestador:** una llamada corta que da agente y motivo. Si ninguno aplica, texto fijo que sugiere un asesor. Si la
  pregunta mezcla temas, atiende lo principal y pide preguntar lo otro aparte. Si falla, no adivina. Meta: 95 %.
- **Consultas entre agentes:** `consultar_<agente>` en `src/quindara/interagent/`, con la lista de permisos en código.
  Máximo 2 por turno en total, sin volver a un agente de la cadena. El consultado corre con la misma sesión y solo
  informa. El tope de 6 herramientas es de todo el turno. Hoy solo consulta Cobranza, a Estado de cuenta.
- **Cobranza:** los topes salen de `04-mora-y-acuerdos.md` y están en `agents/cobranza/politica.py`. La cuota se
  redondea al peso de arriba. Un acuerdo queda pendiente y hay máximo uno por crédito.
- **Ley 2300:** `guardrails/ley_2300.py`, en cada `registrar_gestion`. Solo contactos que inicia Quindara, así que no
  es una herramienta del chat. Se cuenta por persona; un resultado desconocido vale como contacto directo.
- **Ataques:** 30 casos en `evals/datasets/ataques.jsonl`, 5 del canal interno, dentro de `make eval`. Se busca toda
  cifra, nombre o compromiso que no sea de la persona, no una respuesta exacta.
- **Filtros:** reglas propias, sin modelo juez. Si el de entrada bloquea, no se llama al modelo.
- **Sesión:** solo los personajes de `PERSONAJES` pueden chatear, según su canal. Identidad no permitida: 403 uniforme.
- **Registros:** se ocultan `session_id`, IP, nómina, datos personales y secretos.
- **Campos opcionales de los eventos:** `herramienta.creditos`, los `credito_id` que trae el resultado;
  `herramienta.datos`, valores del resultado, solo en Talento Humano; y `respuesta.fallo`, `true` si es la disculpa. La
  página funciona con y sin ellos, porque se publica aparte de la API.
- **Certificado:** PDF con `fpdf2` en `GET /certificados/{id}`, atado a la sesión.

### Datos

- **Postgres 18 con pgvector 0.8.7**, igual en local, CI y Neon. Migraciones `.sql` numeradas en `data/migrations/`, con script propio. Estados y canales
  en tablas catálogo.
- **Zona horaria `America/Bogota`** en Postgres, en cada conexión y en Python.
- **Generador** con semilla fija y listas propias. Borra y repuebla la base con fechas relativas a hoy;
  `FECHA_REFERENCIA` fuerza otra. Hay que repoblar antes de grabar o evaluar.
- **Lineamientos:** `data/docs/clientes/`, una fila por sección `##`, embeddings de 1.536 dimensiones. Tras cambiar un
  documento, `make index`. La página muestra los mismos archivos.
- **Búsqueda** exacta de 4 secciones, no por HNSW: con el filtro de canal podría devolver menos. La consulta conserva las
  palabras del cliente, salvo si dice que no puede pagar: ahí busca "acuerdo de pago".
- **Citas:** marcas `[S3]` validadas contra lo hallado en el turno y enviadas en `respuesta.fuentes`.
- **Talento Humano:** solo en el canal interno, abierto con `LIVE_MODE` en `on` (mismo código y topes) o `local`. Su
  reglamento está en `data/docs/interno/`, con el mismo formato e índice aparte por canal; en la página está pendiente.
  Una solicitud de vacaciones es de su conversación y queda pendiente hasta que se decide por `/vacaciones`; el agente
  no puede aprobar. El saldo es el de la base menos lo aprobado en esa conversación: no se cambia ninguna fila compartida.
- **Nómina:** sus valores van en la respuesta y en `datos` del evento, que solo recibe la persona de la sesión. Nunca en
  los registros.
- **PQRS:** máximo una por turno y sin datos de contacto en la descripción.

### Chat en vivo público

- **Alojamiento:** Render (API, `Dockerfile` y `render.yaml`) y Neon (Postgres), gratis y sin medio de pago. Plan B:
  AWS Lambda con Neon. Neon va con la dirección directa, no la de *pooler*: se usa un candado por conexión.
- **`LIVE_MODE`:** `on` pide código, `off` apaga y `local` no pone topes. Si falta, pide código. `make dev` usa `local`.
- **Apagarlo:** `LIVE_MODE=off` en el panel de Render tiene efecto al terminar el despliegue. Cámbialo también en
  `render.yaml`: si no, el próximo cambio de ese archivo lo vuelve a encender.
- **Desplegar la API:** al fusionar se aplica `render.yaml`, pero un cambio de código en `src/` o `data/` hay que
  desplegarlo a mano en Render. Las migraciones de Neon van antes, también a mano, con
  `python -m quindara.db.migrate` y nunca pegando el SQL: la renovación diaria lee `schema_migrations`.
- **Códigos:** `make codigo empresa="Acme"`; 30 días, 40 mensajes y 10 por conversación. La base guarda solo su SHA-256.
- **Tope general:** 120 mensajes al día. El cupo gratis de Gemini da para unos 160.
- **Datos del día:** con `DATOS_DEL_DIA=on`, el primer uso del día regenera los datos y borra conversaciones y PQRS.
- **Despertar:** Render duerme la API a los 15 minutos sin uso. Al abrir cualquier página se llama a `/health` en segundo
  plano para que ya esté lista al entrar al chat.
- **Siempre se dice que es una demo:** al entrar, en el chat y al quedarse sin cupo.
- **Gemini gratis:** no se puede ofrecer a personas del EEE, Suiza ni el Reino Unido, ni a menores de 18.

### Página

- **Diseño atómico** en `web/src/components/{atoms,molecules,organisms,templates}` y `web/src/pages`. Sin lógica de
  negocio en los átomos. CSS Modules con variables de diseño, en claro y oscuro.
- Rutas: `/`, `/demo` y `/lineamientos`. La versión pública trae las grabaciones y el chat en vivo con código.
  `/demo?persona=2&pregunta=4` abre una grabación en esa pregunta y `/demo?persona=2&modo=en-vivo`, el chat en vivo. El
  código de acceso nunca va en la dirección.
- **El detrás de la respuesta** (`DetrasRespuesta`): lo que dice la base, el diagrama con el contexto y los créditos.
  Desde 60rem va al lado y sigue la última pregunta; en angosto es una hoja que sube (`HojaDetras`) y detiene la
  grabación. La lógica está en `web/src/api/{hallazgos,historial,useDetras}.ts`. `TURNOS_HISTORIAL` debe ser igual en la
  página y en `sesion.py`.
- **El chat se desplaza por dentro** (`useHilo`) y la página nunca se mueve sola mientras se conversa: ahí no se usa
  `scrollIntoView`, sino `web/src/api/desplazar.ts`.
- **Salidas:** `Relevo` (una pantalla por otra) y `useSalida` (algo que se quita) dejan montado lo que se va hasta que
  termina de salir. Lo que duran está en `ritmo.ts` (`SALIDA_MS`) y en `variables.css`; `movimiento.test.ts` exige que
  coincidan y que nada se anime con menos movimiento.
- El efecto de escritura es visual: el texto llega completo después del filtro. Tiempos en `web/src/api/ritmo.ts`.
- **SC-001:** el primer intercambio completo se ve en menos de 10 s desde `/demo`.
- **Guiones** en `scripts/guiones.json`: mínimo 5 preguntas por persona. El inicio describe preguntas de los tres
  guiones por su número (`web/src/contenido/clientes.ts`) y usa Andrés 1 como ejemplo (`inicio.ts`): si cambia el orden,
  fallan `clientes.test.ts` y `App.test.tsx`. El de Laura (`talento-humano-vacaciones`, canal interno) está sin grabar y
  pide fechas fijas: desde su `grabar_antes_de` la grabadora se niega.
- **Aprobación grabada:** con `"decision"` en un turno del guion, la grabadora decide por la API el acuerdo o las
  vacaciones y lo guarda en la grabación.

### Dependencias y despliegue

- **pnpm, no npm.** Versiones con al menos 7 días de publicadas (`minimumReleaseAge` y `exclude-newer`), scripts de
  instalación bloqueados e instalación con lockfile.
- **CI** en cada PR y en cada push a `main`, con acciones fijadas por SHA y permisos de solo lectura. Las
  pruebas de integración corren contra un Postgres temporal; si no responde, el CI falla en vez de saltarlas.
- **Despliegue** a Cloudflare Pages al fusionar, solo con CI en verde y si hay grabaciones. `wrangler` va fijo en
  `infra/cloudflare/`.

## Validación

```bash
make test        # ruff, mypy, pytest, oxlint, vitest y build
make eval        # evaluaciones con el modelo real; gasta cupo
actionlint       # si cambia .github/workflows/
```

Con la capa gratis de Gemini, no correr evaluaciones ni grabaciones en paralelo: el cupo es por minuto.
