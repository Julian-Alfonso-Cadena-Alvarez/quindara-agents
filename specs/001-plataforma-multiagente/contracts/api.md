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
| enrutamiento | opciones, elegido (código o null), motivo |
| agente_activo | agente |
| consulta_agente | de, a, pregunta, respuesta_resumida, salto (1 o 2) |
| herramienta | agente, nombre, argumentos_sin_pii, resultado_resumido |
| pendiente_aprobacion | tipo, id |
| respuesta | texto, fuentes (opcional), bloqueo (opcional: entrada, salida) |
| sin_cupo | motivo (codigo_vencido, tope_diario, proveedor) |

Orden de un turno: `enrutamiento`, `agente_activo`, las herramientas y `respuesta`. `sin_cupo` puede
llegar en cualquier punto y termina el turno.

- `enrutamiento` trae en `opciones` los códigos de los agentes que el orquestador podía elegir en ese
  canal; en `elegido`, uno de ellos, o `null` si ninguno atiende el tema; y en `motivo`, la frase corta
  que dio el orquestador, sin cifras ni datos personales. Si esa frase no se puede mostrar, llega un
  texto fijo.
- Con `elegido` en `null` no hay `agente_activo`: sigue `respuesta` con un texto fijo que sugiere hablar
  con un asesor.
- Si el filtro de entrada bloquea el mensaje, o el canal no tiene agentes, el turno es solo `respuesta`.
- `bloqueo` dice qué filtro cambió la respuesta por un texto fijo: `entrada` detuvo el mensaje antes de
  llamar al modelo; `salida` detuvo lo que escribió el modelo. No dice qué regla se activó.
- Si el orquestador falla, el turno es solo `respuesta` con la disculpa, o solo `sin_cupo`.

`fuentes` es una lista sin repetidos de `{documento, titulo, seccion, ancla}`: las secciones de los
lineamientos que citó el agente, en el orden en que las usó. `documento` es el nombre del archivo sin
número ni extensión, `titulo` y `seccion` son los títulos que se muestran, y `ancla` solo es única dentro
de su documento. Solo aparecen secciones que la búsqueda devolvió en ese turno. El campo falta si no se
citó ninguna, y Estado de cuenta nunca lo envía.
