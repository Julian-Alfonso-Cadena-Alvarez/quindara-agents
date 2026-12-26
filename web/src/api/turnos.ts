import type { DatosPorEvento, EventoAgente } from './eventos.ts'
import type { Paso } from './fuente.ts'

export type EventoDe<N extends keyof DatosPorEvento> = Extract<EventoAgente, { evento: N }>

/** Lo que se lee en la conversación. */
export type EventoChat = EventoDe<'respuesta' | 'pendiente_aprobacion' | 'sin_cupo'>

export interface Turno {
  numero: number
  mensaje: string
  /** Último agente activo en este turno; `null` si no hay ninguno. */
  agente: string | null
  /** Lo atiende un agente distinto al de la respuesta anterior. */
  cambiaAgente: boolean
  /** En esta conversación elige el orquestador, aunque su decisión todavía no llegue. */
  conOrquestador: boolean
  /** Todos los eventos del turno, en orden. */
  eventos: EventoAgente[]
  /** Posición del primer evento entre todos los pasos de la conversación. */
  primerPaso: number
  chat: EventoChat[]
}

/** Ancla de una pregunta en la página. */
export const idPregunta = (numero: number) => `pregunta-${numero}`

/** Agrupa los pasos de una fuente por turno, sin cambiar su orden. */
export function agruparPorTurno(pasos: readonly Paso[], conOrquestador = false): Turno[] {
  const turnos: Turno[] = []
  /** Quien atendió el último turno anterior que llegó a un agente. */
  let anterior: string | null = null
  for (const [i, paso] of pasos.entries()) {
    if (paso.tipo === 'mensaje_usuario') {
      anterior = turnos.at(-1)?.agente ?? anterior
      turnos.push({
        numero: paso.turno + 1,
        mensaje: paso.texto,
        agente: null,
        cambiaAgente: false,
        conOrquestador,
        eventos: [],
        primerPaso: i + 1,
        chat: [],
      })
      continue
    }
    const turno = turnos.at(-1)
    if (turno === undefined) continue
    const { evento } = paso
    turno.eventos.push(evento)
    switch (evento.evento) {
      case 'agente_activo':
        turno.agente = evento.datos.agente
        turno.cambiaAgente = anterior !== null && anterior !== turno.agente
        break
      case 'enrutamiento':
      case 'herramienta':
      case 'consulta_agente':
        break
      default:
        turno.chat.push(evento)
    }
  }
  return turnos
}
