import { quienResponde, terminado, type Turno } from './turnos.ts'

export type EstadoAtiende = 'espera' | 'elige' | 'filtro' | 'atiende'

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
  if (quien === 'aviso') return { quien, estado: 'filtro' }
  return { quien, estado: quien === 'orquestador' ? 'elige' : 'atiende' }
}
