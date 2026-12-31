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

export type SinGuardar = 'entrada' | 'salida' | 'fallo' | 'sin_cupo'

export const terminado = (turno: Turno): boolean =>
  turno.eventos.some((e) => e.evento === 'respuesta' || e.evento === 'sin_cupo')

/** Por qué el turno terminó con un texto fijo que el backend no guarda; `null` si no fue así. */
export function motivoSinGuardar(turno: Turno): SinGuardar | null {
  for (const e of turno.eventos) {
    if (e.evento === 'sin_cupo') return 'sin_cupo'
    if (e.evento !== 'respuesta') continue
    if (e.datos.bloqueo) return e.datos.bloqueo
    // Sin agente ni orquestador no hubo turno que guardar; así se reconoce un fallo sin `fallo`.
    const atendido = turno.eventos.some(
      (previo) => previo.evento === 'agente_activo' || previo.evento === 'enrutamiento',
    )
    return e.datos.fallo || !atendido ? 'fallo' : null
  }
  return null
}

/** Quien firma antes de que llegue la respuesta: el agente que ya se conoce, o `orquestador`. */
export function quienEspera(turno: Turno): string {
  const decision = turno.eventos.find((e) => e.evento === 'enrutamiento')
  return turno.agente ?? decision?.datos.elegido ?? 'orquestador'
}

/** Código del agente, `orquestador` si nadie atiende el tema o `aviso` si el texto es fijo por otra
 *  causa. Sin terminar, quien espera. */
export function quienResponde(turno: Turno): string {
  return motivoSinGuardar(turno) !== null ? 'aviso' : quienEspera(turno)
}
