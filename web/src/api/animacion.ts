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
  /** Ocupa tres: de la pregunta al filtro, al contexto y al orquestador. */
  orquestador: number | null
  /** Uno desde el orquestador; sin él, tres: de la pregunta al filtro, al contexto y al agente. */
  agente: number | null
  acciones: (number | null)[]
  /**
   * Dos: al filtro de salida y a la respuesta. Si el de entrada detuvo la pregunta, también dos: de
   * la pregunta al filtro y del filtro a la respuesta.
   */
  final: number | null
  /** De la respuesta al contexto de la pregunta siguiente. */
  siguiente: number | null
}

/** `desde`: primer evento del turno que se anima; `Infinity` si ninguno. */
export function programar(
  { orquestador, agente, acciones, final, bloqueo }: Recorrido,
  desde: number,
): Programa {
  let tramos = 0
  const reservar = (indice: number | null, cuantos = 1): number | null => {
    if (indice === null || indice < desde) return null
    const inicio = tramos
    tramos += cuantos
    return inicio
  }
  const decidio = orquestador !== null && orquestador.decision !== null
  // Si no se sabe hasta dónde llegó, no hay de dónde salir.
  const conocido = agente.codigo !== null || decidio || bloqueo === 'entrada'
  const indiceFinal = conocido && final ? final.indice : null
  const programa = {
    orquestador: reservar(orquestador?.indice ?? null, 3),
    agente: reservar(agente.indice, decidio ? 1 : 3),
    acciones: acciones.map(({ indice }) => reservar(indice)),
    final: reservar(indiceFinal, 2),
    siguiente: reservar(indiceFinal),
  }
  return { ...programa, tramos }
}
