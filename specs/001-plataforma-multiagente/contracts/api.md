# Contratos de la API

| Método y ruta | Entrada | Salida |
|---|---|---|
| POST /chat | session_id, canal, persona_id, mensaje, codigo_acceso, token_turnstile | Flujo SSE de eventos |
| GET /agentes?canal= | canal | Lista de agentes visibles con nombre y descripción |
| POST /acuerdos/{id}/aprobar | decision (aprobar, rechazar) | Acuerdo con estado nuevo |
| POST /vacaciones/{id}/aprobar | decision | Solicitud con estado nuevo |
| GET /certificados/{id} | id = credito_id; cabecera `X-Session-Id` (nunca en la URL) de una sesión ya abierta del canal clientes | PDF generado al pedirlo; 403 si la sesión no sirve, 404 si el crédito es ajeno o no existe, 422 si el formato es inválido |
| GET /health | | estado, modo_en_vivo (on/off) |

`POST /chat` responde 403 con el mismo cuerpo para toda identidad no permitida, 422 si el formato es
inválido (sin devolver lo enviado) y 413 si el cuerpo pasa de 32 KB. Un mensaje bloqueado por los
guardrails o un fallo interno llegan como `respuesta` con un texto fijo.

## Eventos SSE (los mismos que guardan las grabaciones)

| Evento | Campos |
|---|---|
| agente_activo | agente |
| consulta_agente | de, a, pregunta, respuesta_resumida, salto (1 o 2) |
| herramienta | agente, nombre, argumentos_sin_pii, resultado_resumido |
| pendiente_aprobacion | tipo, id |
| respuesta | texto, fuentes (opcional) |
| sin_cupo | motivo (codigo_vencido, tope_diario, proveedor) |

`fuentes` es una lista sin repetidos de `{documento, titulo, seccion, ancla}`: las secciones de los
lineamientos que citó el agente, en el orden en que las usó. `documento` es el nombre del archivo sin
número ni extensión, `titulo` y `seccion` son los títulos que se muestran, y `ancla` solo es única dentro
de su documento. Solo aparecen secciones que la búsqueda devolvió en ese turno. El campo falta si no se
citó ninguna, y Estado de cuenta nunca lo envía.
