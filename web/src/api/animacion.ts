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
  /** Ocupa dos: de la pregunta al filtro y del filtro al orquestador. */
  orquestador: number | null
  /** Uno desde el orquestador; sin él, dos: de la pregunta al filtro y del filtro al agente. */
  agente: number | null
  acciones: (number | null)[]
  /** Si el filtro detuvo la pregunta, dos: de la pregunta al filtro y del filtro a la respuesta. */
  final: number | null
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
  const detenida = bloqueo === 'entrada'
  const conocido = agente.codigo !== null || decidio || detenida
  const programa = {
    orquestador: reservar(orquestador?.indice ?? null, 2),
    agente: reservar(agente.indice, decidio ? 1 : 2),
    acciones: acciones.map(({ indice }) => reservar(indice)),
    // Si no se sabe hasta dónde llegó, no hay de dónde salir.
    final: conocido ? reservar(final?.indice ?? null, detenida ? 2 : 1) : null,
  }
  return { ...programa, tramos }
}
