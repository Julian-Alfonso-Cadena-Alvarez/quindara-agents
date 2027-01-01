# Grabaciones de la demo

Conversaciones que la página reproduce sin backend. Las escribe `scripts/record.py` (T017) con
**corridas reales** del modelo; no se escriben ni se corrigen a mano. Los datos de prueba del
reproductor están en `web/src/api/__fixtures__/` y no se publican.

Los tipos están en `web/src/api/grabacion.ts` y `eventos.ts`; la validación, en `validacion.ts`.

## `index.json`

Lista de grabaciones disponibles, en el orden en que se muestran. `[]` si no hay ninguna.

```
[ { "id": string, "titulo": string, "personaje": string, "fecha_grabacion": string } ]
```

Los cuatro campos repiten los de cada grabación y el `id` no se repite.

## `{id}.json`

```
{
  "version": 1,
  "id": string,
  "titulo": string,
  "canal": "clientes" | "interno",
  "persona_id": number,
  "personaje": string,
  "fecha_grabacion": string,
  "modelo": string,
  "contexto": object,
  "colaborador": object,
  "turnos": [
    {
      "mensaje_usuario": string,
      "eventos": [ { "t_ms": number, "evento": string, "datos": object } ],
      "decision": object
    }
  ]
}
```

- `id`: igual al nombre del archivo sin `.json`; minúsculas, números, `-` y `_`.
- `persona_id`: entero.
- `fecha_grabacion`: ISO 8601 con zona, por ejemplo `2026-12-21T10:30:00-05:00`.
- `contexto` y `colaborador`: ficha de la persona (abajo). Con `canal` en `clientes` va `contexto`; en `interno`,
  `colaborador`; nunca las dos. `contexto` es opcional: sin él la conversación se reproduce igual.
- `turnos` y `eventos`: al menos un elemento cada uno.
- `t_ms`: milisegundos desde el inicio del turno; no negativo y nunca menor que el del evento anterior.
  Se guarda el tiempo real: el reproductor recorta las esperas largas.
- `decision`: opcional. Lo que se decidió sobre el acuerdo o las vacaciones que se pidieron en ese turno (abajo). La
  grabadora la toma por la API después de la respuesta, con la misma sesión, y la página la muestra al final del turno.
- Los campos adicionales se ignoran.

## `contexto`

Datos de la persona en la base a la fecha de la grabación. Los calcula `scripts/ficha.py` con las mismas
funciones que usa el agente; no se escriben a mano. `record.py --solo-ficha` los agrega a una grabación
existente sin tocar la conversación, y se niega si la base ya no es la de ese día.

```
{
  "fecha_datos": "AAAA-MM-DD",
  "saldo_total": string,
  "valor_vencido_total": string,
  "dias_mora": number,
  "creditos": [
    {
      "credito_id": number, "producto": string, "estado": "al_dia" | "en_mora" | "cancelado",
      "monto": string, "tasa": string, "plazo_meses": number,
      "cuotas_pagadas": number, "cuotas_vencidas": number, "cuotas_por_vencer": number,
      "saldo": string, "valor_vencido": string,
      "vencida_desde": "AAAA-MM-DD" | null, "dias_mora": number,
      "proxima_cuota": { "numero": number, "vence": "AAAA-MM-DD", "valor": string } | null
    }
  ],
  "ultimos_pagos": [
    { "credito_id": number, "fecha": "AAAA-MM-DD", "valor": string, "canal": string }
  ]
}
```

Los montos y la tasa ya vienen con formato (`$ 1.234.567`, `24,50 % EA`). `dias_mora` es el del crédito más
atrasado. `creditos` tiene al menos uno; `ultimos_pagos`, tres como máximo, del más reciente al más antiguo.

## `colaborador`

La ficha de una persona del canal interno, también de la base y a la fecha de la grabación.
`--solo-ficha` no la actualiza: esa conversación se vuelve a grabar completa.

```
{ "fecha_datos": "AAAA-MM-DD", "cargo": string, "dias_disponibles": string }
```

`dias_disponibles` son los de antes de la conversación: lo que se aprueba en ella no los cambia.

## `decision`

Del asesor, sobre un acuerdo de pago:

```
{ "acuerdo_id": number, "estado": "aprobado" | "rechazado" }
```

Del jefe, sobre una solicitud de vacaciones, con el saldo que devolvió la API al decidir:

```
{
  "solicitud_id": number,
  "estado": "aprobada" | "rechazada",
  "saldo": { "disponibles": string, "aprobados": string, "pendientes": string, "puede_pedir": string }
}
```

Los días van como texto: `12` o `12,5`. `disponibles` ya descuenta los aprobados y todavía incluye los pendientes;
`puede_pedir` también quita los pendientes.

## `datos` de cada evento

Mismos nombres que `specs/001-plataforma-multiagente/contracts/api.md`.

| `evento` | `datos` |
|---|---|
| `enrutamiento` | `opciones`: lista de string, con al menos uno; `elegido`: uno de ellos o `null`; `motivo`: string |
| `agente_activo` | `agente`: string |
| `consulta_agente` | `de`, `a`, `pregunta`, `respuesta_resumida`: string; `salto`: 1 o 2 |
| `herramienta` | `agente`, `nombre`, `resultado_resumido`: string; `argumentos_sin_pii`: objeto; `creditos` (opcional): lista de enteros; `datos` (opcional): objeto |
| `pendiente_aprobacion` | `tipo`: string; `id`: entero |
| `respuesta` | `texto`: string; `fuentes` (opcional): lista de `{documento, titulo, seccion, ancla}`, todos string; `bloqueo` (opcional): `entrada` o `salida`; `fallo` (opcional): `true` |
| `sin_cupo` | `motivo`: `codigo_vencido`, `tope_diario` o `proveedor` |

`enrutamiento` es la decisión del orquestador y va antes de `agente_activo`. Falta en las grabaciones
anteriores a T022 y en los turnos que bloquea el filtro de entrada, que solo traen `respuesta`. Con
`elegido` en `null` tampoco hay `agente_activo`. `motivo` es la frase que dio el modelo, o un texto fijo
si no se podía mostrar.

`fuentes` trae las secciones de los lineamientos que citó el agente, sin repetidas; falta si no citó
ninguna. `ancla` es única dentro de `documento`, no entre documentos. El `texto` no lleva marcas de cita.

`bloqueo` aparece solo si un filtro cambió la respuesta por un texto fijo: `entrada` detuvo la pregunta
antes de llamar al modelo; `salida` detuvo lo que escribió el modelo.

`creditos` son los `credito_id` que trae el resultado de la herramienta, no los que menciona la respuesta; falta si
el resultado no trae ninguno o si la herramienta falló. Las grabaciones anteriores a este campo no lo traen.

`datos` son los valores del resultado que la página muestra en el detrás de la respuesta. Solo los manda Talento
Humano, y faltan si la herramienta no encontró o no creó lo que se pidió. Según `tipo`, todos los demás string salvo
los `numero`:

- `saldo_vacaciones`: `disponibles`, `pendientes`, `puede_pedir` y `solicitudes`, lista de `{numero, estado}`.
- `solicitud_vacaciones`: `numero`, `desde`, `hasta`, `dias_habiles` y `estado`.
- `desprendible`: `mes` (`AAAA-MM`), `devengado`, `deducciones` y `neto`.

`fallo` aparece solo si `texto` es la disculpa por un fallo interno. Un turno con `fallo` o `bloqueo` no entra
al historial de la conversación.

Pueden ir vacíos `respuesta_resumida` y `resultado_resumido`; los demás textos, no.
