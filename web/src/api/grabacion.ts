import type { EventoAgente } from './eventos.ts'

/** Formato documentado en `docs/formato-grabaciones.md`; lo escribe `scripts/record.py`. */
export type EventoGrabado = EventoAgente & {
  /** Milisegundos desde el inicio del turno. */
  t_ms: number
}

export interface TurnoGrabado {
  mensaje_usuario: string
  eventos: EventoGrabado[]
}

export const CANALES = ['clientes', 'interno'] as const
export type Canal = (typeof CANALES)[number]

export interface ResumenGrabacion {
  id: string
  titulo: string
  personaje: string
  /** ISO 8601 con zona horaria. */
  fecha_grabacion: string
}

export interface Grabacion extends ResumenGrabacion {
  version: 1
  canal: Canal
  persona_id: number
  modelo: string
  turnos: TurnoGrabado[]
}
