import { motivoSinGuardar, terminado, type Turno } from './turnos.ts'

/** El mismo tope de `src/quindara/sesion.py`. */
export const TURNOS_HISTORIAL = 6

export type SinGuardar = 'entrada' | 'salida' | 'fallo' | 'sin_cupo'

export interface PreguntaRecordada {
  numero: number
  mensaje: string
  agente: string | null
}

export interface Historial {
  antes: PreguntaRecordada[]
  /** `null` mientras el turno no termine. */
  despues: PreguntaRecordada[] | null
  /** Por qué no se suma; `null` si se suma o si no ha terminado. */
  sinGuardar: SinGuardar | null
}

const guardado = (turno: Turno) => terminado(turno) && motivoSinGuardar(turno) === null
const recordada = ({ numero, mensaje, agente }: Turno): PreguntaRecordada => ({
  numero,
  mensaje,
  agente,
})

/** Qué preguntas recibe como contexto la número `numero` y cuáles recibirá la siguiente. */
export function historialDe(turnos: readonly Turno[], numero: number): Historial {
  const guardadas = turnos.filter((t) => t.numero < numero && guardado(t)).map(recordada)
  const antes = guardadas.slice(-TURNOS_HISTORIAL)
  const turno = turnos.find((t) => t.numero === numero)
  if (turno === undefined || !terminado(turno)) return { antes, despues: null, sinGuardar: null }
  const sinGuardar = motivoSinGuardar(turno)
  const despues = sinGuardar ? antes : [...guardadas, recordada(turno)].slice(-TURNOS_HISTORIAL)
  return { antes, despues, sinGuardar }
}
