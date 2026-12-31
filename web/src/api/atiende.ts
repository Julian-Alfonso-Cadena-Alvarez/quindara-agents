import {
  motivoSinGuardar,
  quienResponde,
  terminado,
  type SinGuardar,
  type Turno,
} from './turnos.ts'

export type EstadoAtiende =
  | 'espera'
  | 'elige'
  | 'atiende'
  | 'filtro'
  | 'filtro_salida'
  | 'sin_respuesta'

/** Lo que pasó cuando firma `aviso`: no siempre fue un filtro. */
const ESTADOS_AVISO: Readonly<Record<SinGuardar, EstadoAtiende>> = {
  entrada: 'filtro',
  salida: 'filtro_salida',
  fallo: 'sin_respuesta',
  sin_cupo: 'sin_respuesta',
}

export interface Atiende {
  /** `orquestador`, `aviso` o el código de un agente. */
  quien: string
  estado: EstadoAtiende
}

/**
 * Quién atiende la conversación y qué hace. Mientras se elige a quien sigue, continúa el anterior;
 * una pregunta que no terminó no cambia nada. `enCurso`: el último turno todavía puede avanzar.
 * `preguntando`: su pregunta aún se escribe y nadie la ha recibido.
 */
export function atiendeEn(
  turnos: readonly Turno[],
  enCurso: boolean,
  preguntando: boolean,
): Atiende {
  const ultimo = turnos.at(-1)
  const anterior = turnos.findLast(terminado)
  const quien = anterior ? quienResponde(anterior) : 'orquestador'
  if (enCurso && !preguntando && ultimo && !terminado(ultimo)) {
    const elegido = quienResponde(ultimo)
    return { quien: elegido === 'orquestador' ? quien : elegido, estado: 'espera' }
  }
  const motivo = anterior ? motivoSinGuardar(anterior) : null
  if (motivo !== null) return { quien, estado: ESTADOS_AVISO[motivo] }
  return { quien, estado: quien === 'orquestador' ? 'elige' : 'atiende' }
}
