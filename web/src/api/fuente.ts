import type { Escribiendo } from './escritor.ts'
import type { EventoAgente } from './eventos.ts'

/** Lo que la página va mostrando, en orden: mensajes del usuario y eventos de los agentes. */
export type Paso =
  | { tipo: 'mensaje_usuario'; turno: number; texto: string }
  | { tipo: 'evento'; turno: number; evento: EventoAgente }

export type Fase = 'inactivo' | 'en_curso' | 'pausado' | 'terminado' | 'cancelado' | 'error'

/** Instantánea inmutable: cada cambio crea un objeto nuevo. */
export interface EstadoFuente {
  readonly fase: Fase
  readonly pasos: readonly Paso[]
  /** El último mensaje o respuesta, mientras se escribe; `null` si todo está a la vista. */
  readonly escribiendo: Escribiendo | null
  /** Solo con fase `error`. */
  readonly error: Error | null
}

/**
 * Fuente de eventos de una conversación. La implementan el reproductor de grabaciones y el
 * cliente SSE en vivo. `suscribir` y `obtenerEstado` encajan en `useSyncExternalStore`, así que
 * no deben depender de `this`.
 */
export interface FuenteEventos<E extends EstadoFuente = EstadoFuente> {
  readonly obtenerEstado: () => E
  /** Avisa en cada cambio de estado. Devuelve la función para dejar de escuchar. */
  readonly suscribir: (oyente: () => void) => () => void
  /** Empieza desde cero. Al abortar `signal` pasa a `cancelado` y libera sus recursos. */
  readonly iniciar: (signal?: AbortSignal) => void
  readonly cancelar: () => void
}
