# Research: Plataforma multi-agente de Quindara Financiera

Fecha: 2026-12-20. Fuentes: páginas oficiales de cada servicio.

## Orquestación de agentes
- **Decision**: Microsoft Agent Framework (Python), patrón handoff para dueño de la conversación y
  agente-como-herramienta para consultas entre agentes.
- **Rationale**: Trae handoff, aprobación humana de herramientas y telemetría; tiene versión .NET.
- **Alternatives**: LangGraph (más pedido en ofertas), bucle propio (más trabajo).

## Proveedor del modelo
- **Decision**: Gemini API, capa gratis, sin facturación conectada. `gemini-2.5-flash-lite` para el
  orquestador; un modelo Flash para los agentes; `gemini-embedding-001` para embeddings.
- **Rationale**: $0; sin facturación no hay cobros posibles. Agent Framework acepta `base_url`
  compatible con OpenAI y tiene proveedor de Gemini, así que se cambia a Azure OpenAI por
  configuración.
- **Riesgos**: los límites de la capa gratis pueden cambiar; la capa gratis usa el contenido para
  mejorar productos de Google (aceptable: datos sintéticos).
- **Alternatives**: OpenRouter con crédito prepago y límite por clave; Azure OpenAI (fase posterior).

## Hospedaje
- **Decision**: Cloudflare Pages (página y grabaciones), Render gratis (API), Neon gratis (Postgres +
  pgvector), Cloudflare Turnstile (anti-bots).
- **Rationale**: $0 al mes. Render: 750 h/mes, se apaga tras 15 min sin tráfico, ~1 min para despertar.
  Neon: 1 GB, 100 CU-h/mes, pgvector incluido, se apaga tras 5 min.
- **Alternatives evaluadas**:
  - **AWS Amplify, plan Basic** (reel revisado el 2026-12-20, verificado en aws.amazon.com): $0, sin
    excedentes (al agotar cupo se pausa), 25 apps, 2 backends, Postgres 17 de 1 GB por backend,
    100 GB de transferencia. Sirve para alojar la página. No sirve para la API: su código de servidor
    es el de frameworks web como Next.js o funciones Lambda aparte, que se cobran por fuera del plan;
    no documenta Python ni pgvector, y un backend sin uso por 7 días queda pausado hasta reanudarlo a
    mano con la CLI.
  - Azure Static Web Apps + Container Apps: requiere cuenta de Azure (fase posterior).

## Grabaciones del modo demo
- **Decision**: `scripts/record.py` corre los guiones contra el modelo real y guarda eventos AG-UI en
  JSON dentro de `web/public/recordings/`.
- **Rationale**: La página reproduce sin backend; la demo nunca falla ni cuesta.

## Ley 2300 de 2023
- **Decision**: la regla se aplica a `registrar_gestion` (contacto saliente), no a respuestas de chat
  iniciadas por el cliente.
- **Rationale**: La ley regula cuándo y por dónde la empresa contacta al deudor.
