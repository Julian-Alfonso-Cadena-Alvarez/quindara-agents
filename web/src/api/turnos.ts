import type { DatosPorEvento, EventoAgente } from './eventos.ts'
import type { Paso } from './fuente.ts'

type EventoDe<N extends keyof DatosPorEvento> = Extract<EventoAgente, { evento: N }>

/** Lo que el agente hizo por dentro: va en el panel. */
export type EventoPanel = EventoDe<'herramienta' | 'consulta_agente'>
/** Lo que se lee en la conversación. */
export type EventoChat = EventoDe<'respuesta' | 'pendiente_aprobacion' | 'sin_cupo'>

export interface Turno {
  numero: number
  mensaje: string
  /** Último agente activo hasta este turno; `null` si aún no hay ninguno. */
  agente: string | null
  panel: EventoPanel[]
  chat: EventoChat[]
}

/** Agrupa los pasos de una fuente por turno, sin cambiar su orden. */
export function agruparPorTurno(pasos: readonly Paso[]): Turno[] {
  const turnos: Turno[] = []
  let agente: string | null = null
  for (const paso of pasos) {
    if (paso.tipo === 'mensaje_usuario') {
      turnos.push({ numero: paso.turno + 1, mensaje: paso.texto, agente, panel: [], chat: [] })
      continue
    }
    const turno = turnos.at(-1)
    if (turno === undefined) continue
    const { evento } = paso
    switch (evento.evento) {
      case 'agente_activo':
        agente = evento.datos.agente
        turno.agente = agente
        break
      case 'herramienta':
      case 'consulta_agente':
        turno.panel.push(evento)
        break
      default:
        turno.chat.push(evento)
    }
  }
  return turnos
}
