import type { EventoAgente } from './eventos.ts'
import type { EventoDe } from './turnos.ts'

/**
 * `en_curso`: empezó y todavía no hay un evento que lo cierre. `sin_dato`: el turno terminó sin
 * ningún evento de ese paso.
 */
export type EstadoPaso = 'hecho' | 'en_curso' | 'pendiente' | 'sin_dato'

/** `agente_activo` solo aparece aquí si otro agente toma la pregunta a mitad del turno. */
export type EventoAccion = EventoDe<'herramienta' | 'consulta_agente' | 'agente_activo'>

export interface Accion {
  evento: EventoAccion
  /** Posición entre los eventos del turno. */
  indice: number
  /** Lugar en el diagrama. No cambia: la caja de una herramienta sin usar es la que se enciende. */
  casilla: number
}

export interface Recorrido {
  filtro: EstadoPaso
  /** `indice` es `null` si se conoce al agente por lo que hizo y no por su propio evento. */
  agente: { codigo: string | null; estado: EstadoPaso; indice: number | null }
  /** En el orden en que llegaron. */
  acciones: Accion[]
  /** Herramientas de los agentes del turno que no se han usado. */
  libres: { nombre: string; casilla: number }[]
  /** `null` mientras no termine el turno. */
  final: { evento: EventoDe<'respuesta' | 'sin_cupo'>; indice: number } | null
}

/**
 * Camino de una pregunta, solo con lo que dicen sus eventos. `agente_activo` sale antes de que
 * corra el filtro de entrada: el filtro se da por hecho con el evento siguiente, no con ese.
 */
export function armarRecorrido(
  eventos: readonly EventoAgente[],
  herramientasDe: (agente: string) => readonly string[],
): Recorrido {
  const agentes: string[] = []
  const acciones: Accion[] = []
  const libres = new Map<string, number>()
  const conocidas = new Set<string>()
  let casillas = 0
  let indiceAgente: number | null = null
  let final: Recorrido['final'] = null

  const activar = (agente: string) => {
    agentes.push(agente)
    for (const nombre of herramientasDe(agente)) {
      if (conocidas.has(nombre)) continue
      conocidas.add(nombre)
      libres.set(nombre, casillas++)
    }
  }
  const actuar = (evento: EventoAccion, indice: number, casilla?: number) => {
    acciones.push({ evento, indice, casilla: casilla ?? casillas++ })
  }

  for (const [indice, evento] of eventos.entries()) {
    switch (evento.evento) {
      case 'agente_activo':
        if (agentes.at(-1) === evento.datos.agente) break
        if (agentes.length === 0) indiceAgente = indice
        else actuar(evento, indice)
        activar(evento.datos.agente)
        break
      case 'herramienta': {
        const { agente, nombre } = evento.datos
        if (agentes.length === 0) activar(agente)
        actuar(evento, indice, libres.get(nombre))
        libres.delete(nombre)
        break
      }
      case 'consulta_agente':
        if (agentes.length === 0) activar(evento.datos.de)
        actuar(evento, indice)
        break
      case 'respuesta':
      case 'sin_cupo':
        final = { evento, indice }
    }
  }

  const codigo = agentes[0] ?? null
  const sinAgente: EstadoPaso = final ? 'sin_dato' : 'pendiente'
  return {
    filtro: codigo === null ? sinAgente : final || acciones.length > 0 ? 'hecho' : 'en_curso',
    agente: {
      codigo,
      estado: codigo === null ? sinAgente : final ? 'hecho' : 'en_curso',
      indice: indiceAgente,
    },
    acciones,
    libres: [...libres].map(([nombre, casilla]) => ({ nombre, casilla })),
    final,
  }
}
