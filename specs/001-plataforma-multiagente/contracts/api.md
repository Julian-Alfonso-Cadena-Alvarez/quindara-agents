# Contratos de la API

| Método y ruta | Entrada | Salida |
|---|---|---|
| POST /chat | session_id, canal, persona_id, mensaje, codigo_acceso, token_turnstile | Flujo SSE de eventos |
| GET /agentes?canal= | canal | Lista de agentes visibles con nombre y descripción |
| POST /acuerdos/{id}/aprobar | decision (aprobar, rechazar) | Acuerdo con estado nuevo |
| POST /vacaciones/{id}/aprobar | decision | Solicitud con estado nuevo |
| GET /health | | estado, modo_en_vivo (on/off) |

## Eventos SSE (los mismos que guardan las grabaciones)

| Evento | Campos |
|---|---|
| agente_activo | agente |
| consulta_agente | de, a, pregunta, respuesta_resumida, salto (1 o 2) |
| herramienta | agente, nombre, argumentos_sin_pii, resultado_resumido |
| pendiente_aprobacion | tipo, id |
| respuesta | texto |
| sin_cupo | motivo (codigo_vencido, tope_diario, proveedor) |
