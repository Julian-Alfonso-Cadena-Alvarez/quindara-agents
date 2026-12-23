import type { Recorrido } from './recorrido.ts'

/** Cómo se mueve el diagrama. Los pasos y sus estados no dependen de esto. */
export interface Movimiento {
  /** `false`: todo se pinta de una vez en su estado final. */
  animar: boolean
  pausado: boolean
  velocidad: number
  /** Se anima solo lo que llegó desde este paso de la conversación; lo anterior ya está quieto. */
  desde: number
}

/**
 * Salida de los pulsos de un lote, contada en tramos. Lo que llega junto sale en orden; los
 * estilos reparten entre todos los tramos un tiempo máximo, así que nunca se acumulan.
 * `null`: no es de este lote.
 */
export interface Programa {
  /** Cuántos tramos hay en el lote. */
  tramos: number
  /** Ocupa dos: de la pregunta al filtro y del filtro al agente. */
  agente: number | null
  acciones: (number | null)[]
  final: number | null
}

/** `desde`: primer evento del turno que se anima; `Infinity` si ninguno. */
export function programar({ agente, acciones, final }: Recorrido, desde: number): Programa {
  let tramos = 0
  const reservar = (indice: number | null, cuantos = 1): number | null => {
    if (indice === null || indice < desde) return null
    const inicio = tramos
    tramos += cuantos
    return inicio
  }
  const programa = {
    agente: reservar(agente.indice, 2),
    acciones: acciones.map(({ indice }) => reservar(indice)),
    // Sin agente no hay de dónde salir.
    final: agente.codigo === null ? null : reservar(final?.indice ?? null),
  }
  return { ...programa, tramos }
}
