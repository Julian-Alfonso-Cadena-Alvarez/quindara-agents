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
  "turnos": [
    {
      "mensaje_usuario": string,
      "eventos": [ { "t_ms": number, "evento": string, "datos": object } ]
    }
  ]
}
```

- `id`: igual al nombre del archivo sin `.json`; minúsculas, números, `-` y `_`.
- `persona_id`: entero.
- `fecha_grabacion`: ISO 8601 con zona, por ejemplo `2026-12-21T10:30:00-05:00`.
- `turnos` y `eventos`: al menos un elemento cada uno.
- `t_ms`: milisegundos desde el inicio del turno; no negativo y nunca menor que el del evento anterior.
  Se guarda el tiempo real: el reproductor recorta las esperas largas.
- Los campos adicionales se ignoran.

## `datos` de cada evento

Mismos nombres que `specs/001-plataforma-multiagente/contracts/api.md`.

| `evento` | `datos` |
|---|---|
| `agente_activo` | `agente`: string |
| `consulta_agente` | `de`, `a`, `pregunta`, `respuesta_resumida`: string; `salto`: 1 o 2 |
| `herramienta` | `agente`, `nombre`, `resultado_resumido`: string; `argumentos_sin_pii`: objeto |
| `pendiente_aprobacion` | `tipo`: string; `id`: entero |
| `respuesta` | `texto`: string |
| `sin_cupo` | `motivo`: `codigo_vencido`, `tope_diario` o `proveedor` |

Pueden ir vacíos `respuesta_resumida` y `resultado_resumido`; los demás textos, no.
