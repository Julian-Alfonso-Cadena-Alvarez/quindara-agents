# Contratos de la API

| Método y ruta | Entrada | Salida |
|---|---|---|
| POST /chat | session_id, canal, persona_id, mensaje, codigo_acceso, token_turnstile | Flujo SSE de eventos |
| POST /acceso | codigo_acceso | restantes_codigo, restantes_conversacion; no gasta mensajes. 403 o 429 con `motivo` si no se puede entrar |
| POST /ficha | persona_id, codigo_acceso | créditos y pagos de un personaje con los datos de hoy, igual que `contexto` en las grabaciones; no gasta mensajes. 403 o 429 con `motivo`; 404 si no es de la demo |
| GET /agentes?canal= | canal | Lista de agentes visibles con nombre y descripción |
| GET /acuerdos/{id} | cabecera X-Session-Id | id, credito_id, producto, valor_vencido y valor_cuota {valor, texto}, dias_mora, dias_mora_maximo, cuotas_propuestas y estado (pendiente, aprobado, rechazado); 403 sin una sesión de cliente, 404 si esa conversación no lo pidió |
| POST /acuerdos/{id}/aprobar | cabecera X-Session-Id; decision (aprobar, rechazar) | lo mismo que GET, ya decidido; 409 si ya no está pendiente. En la demo decide, como asesor, la misma conversación que lo pidió |
| POST /vacaciones/{id}/aprobar | decision | Solicitud con estado nuevo. Por construir: falta definir quién aprueba |
| GET /certificados/{id} | id = credito_id; cabecera `X-Session-Id` (nunca en la URL) de una sesión ya abierta del canal clientes | PDF generado al pedirlo; 403 si la sesión no sirve, 404 si el crédito es ajeno o no existe, 422 si el formato es inválido |
| GET /health | | estado, modo_en_vivo (`on`: con código; `off`: apagado; `local`: sin código ni topes) |

`POST /chat` responde 403 con el mismo cuerpo para toda identidad no permitida, 422 si el formato es
inválido (sin devolver lo enviado) y 413 si el cuerpo pasa de 32 KB. Un mensaje bloqueado por los
guardrails o un fallo interno llegan como `respuesta` con un texto fijo.

Con `modo_en_vivo` en `on`, cada mensaje aceptado de `/chat` trae las cabeceras `X-Restantes-Codigo` y
`X-Restantes-Conversacion`. Si no se acepta, el turno es solo `sin_cupo` y no se escribe nada en la base.
`token_turnstile` se acepta, pero todavía no se valida.

## Eventos SSE (los mismos que guardan las grabaciones)

| Evento | Campos |
|---|---|
| enrutamiento | opciones, elegido (código o null), motivo |
| agente_activo | agente |
| consulta_agente | de, a, pregunta, respuesta_resumida, salto (1 o 2) |
| herramienta | agente, nombre, argumentos_sin_pii, resultado_resumido, creditos (opcional) |
| pendiente_aprobacion | tipo, id |
| respuesta | texto, fuentes (opcional), bloqueo (opcional: entrada, salida), fallo (opcional: true) |
| sin_cupo | motivo (apagado, codigo_invalido, codigo_vencido, muchos_intentos, proveedor, tope_codigo, tope_conversacion, tope_diario) |

Orden de un turno: `enrutamiento`, `agente_activo`, las herramientas y consultas, y `respuesta`. `sin_cupo` puede
llegar en cualquier punto y termina el turno.

- `enrutamiento` trae en `opciones` los códigos de los agentes que el orquestador podía elegir en ese
  canal; en `elegido`, uno de ellos, o `null` si ninguno atiende el tema; y en `motivo`, la frase corta
  que dio el orquestador, sin cifras ni datos personales. Si esa frase no se puede mostrar, llega un
  texto fijo.
- Con `elegido` en `null` no hay `agente_activo`: sigue `respuesta` con un texto fijo que sugiere hablar
  con un asesor.
- Si el filtro de entrada bloquea el mensaje, o el canal no tiene agentes, el turno es solo `respuesta`.
- El canal `interno` solo tiene agente, Talento Humano, con `modo_en_vivo` en `local`.
- `bloqueo` dice qué filtro cambió la respuesta por un texto fijo: `entrada` detuvo el mensaje antes de
  llamar al modelo; `salida` detuvo lo que escribió el modelo. No dice qué regla se activó.
- Si el orquestador falla, el turno es solo `respuesta` con la disculpa, o solo `sin_cupo`.
- `fallo` va en `true` si `texto` es la disculpa por un fallo interno; si no, falta.
- Un turno con `fallo` o `bloqueo` no entra al historial: el siguiente mensaje no lo tiene en su contexto.

`creditos` es la lista de `credito_id` que trae el resultado de la herramienta, sin repetidos y en orden de
aparición. No son los que menciona la respuesta. El campo falta si el resultado no trae ninguno, por ejemplo si no
aplica un acuerdo, o si la herramienta falló.

`fuentes` es una lista sin repetidos de `{documento, titulo, seccion, ancla}`: las secciones de los
lineamientos que citó el agente, en el orden en que las usó. `documento` es el nombre del archivo sin
número ni extensión, `titulo` y `seccion` son los títulos que se muestran, y `ancla` solo es única dentro
de su documento. Solo aparecen secciones que la búsqueda devolvió en ese turno. El campo falta si no se
citó ninguna, y Estado de cuenta nunca lo envía. En el canal interno son secciones del reglamento interno,
que la página de lineamientos no tiene.

`consulta_agente` llega cuando el agente consultado ya respondió. Las herramientas que él usó llegan antes,
con su nombre en `agente`. `salto` es el número de la consulta en ese turno: una consulta dentro de otra lleva
el 2 y llega antes que la que la contiene. `pregunta` y `respuesta_resumida` van en una línea, sin datos
personales y con máximo 300 y 200 caracteres. Una consulta que no se hizo (sin permiso, de vuelta o pasado el
tope de 2) llega como `herramienta`, con el resultado "No se hizo la consulta".

`pendiente_aprobacion` llega justo después de la `herramienta` que lo dejó. `tipo` es `acuerdo` o
`vacaciones`, e `id`, su número. Llega aunque después falle o se bloquee la respuesta: la
solicitud ya existe. Un crédito tiene máximo un acuerdo pendiente, y ninguno nuevo si ya hay uno aprobado.
