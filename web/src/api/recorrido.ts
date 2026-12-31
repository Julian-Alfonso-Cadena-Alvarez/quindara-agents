import type { EventoAgente, Filtro } from './eventos.ts'
import type { EventoDe } from './turnos.ts'

/**
 * `en_curso`: empezó y todavía no hay un evento que lo cierre. `sin_dato`: el turno terminó sin
 * ningún evento de ese paso.
 */
export type EstadoPaso = 'hecho' | 'en_curso' | 'pendiente' | 'sin_dato'

/** Entre quiénes podía elegir el orquestador, a quién eligió y el motivo que dio. */
export type Decision = EventoDe<'enrutamiento'>['datos']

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
  /** `null` si no intervino. Sin `decision`, todavía no ha elegido. */
  orquestador: { decision: Decision | null; indice: number | null } | null
  /** `indice` es `null` si se conoce al agente por lo que hizo y no por su propio evento. */
  agente: { codigo: string | null; estado: EstadoPaso; indice: number | null }
  /** En el orden en que llegaron. */
  acciones: Accion[]
  /** Herramientas de los agentes del turno que no se han usado. */
  libres: { nombre: string; casilla: number }[]
  /** `omitida`: el turno terminó sin un texto completo del modelo que revisar. */
  salida: 'hecho' | 'pendiente' | 'omitida'
  /** `null` mientras no termine el turno. */
  final: { evento: EventoDe<'respuesta' | 'sin_cupo'>; indice: number } | null
  /** El filtro que detuvo el turno; `null` si ninguno, o si la grabación no lo dice. */
  bloqueo: Filtro | null
}

function estadoSalida(final: Recorrido['final'], conAgente: boolean): Recorrido['salida'] {
  if (final === null) return 'pendiente'
  if (final.evento.evento === 'sin_cupo') return 'omitida'
  const { bloqueo, fallo } = final.evento.datos
  if (bloqueo) return bloqueo === 'salida' ? 'hecho' : 'omitida'
  return conAgente && !fallo ? 'hecho' : 'omitida'
}

/**
 * Camino de una pregunta, solo con lo que dicen sus eventos. Sin orquestador, `agente_activo` sale
 * antes de que corra el filtro de entrada: el filtro se da por hecho con el evento siguiente, no con
 * ese. `enrutamiento`, en cambio, llega después del filtro.
 */
export function armarRecorrido(
  eventos: readonly EventoAgente[],
  herramientasDe: (agente: string) => readonly string[],
  /** La conversación tiene orquestador: se muestra desde antes de que elija. */
  conOrquestador = false,
): Recorrido {
  const agentes: string[] = []
  const acciones: Accion[] = []
  const libres = new Map<string, number>()
  const conocidas = new Set<string>()
  let casillas = 0
  let indiceAgente: number | null = null
  let decision: Decision | null = null
  let indiceDecision: number | null = null
  let final: Recorrido['final'] = null
  let bloqueo: Filtro | null = null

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
      case 'enrutamiento':
        decision = evento.datos
        indiceDecision = indice
        if (agentes.length > 0 || decision.elegido === null) break
        // Desde aquí ya se sabe quién atiende: su `agente_activo` no agrega nada.
        indiceAgente = indice
        activar(decision.elegido)
        break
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
        if (evento.evento === 'respuesta') bloqueo = evento.datos.bloqueo ?? null
    }
  }

  const codigo = agentes[0] ?? null
  const sinAgente: EstadoPaso = final ? 'sin_dato' : 'pendiente'
  const filtrada =
    bloqueo === 'entrada' ||
    decision !== null ||
    (codigo !== null && (final !== null || acciones.length > 0))
  const esperando = conOrquestador && eventos.length === 0
  return {
    filtro: filtrada ? 'hecho' : codigo !== null || esperando ? 'en_curso' : sinAgente,
    orquestador: decision || esperando ? { decision, indice: indiceDecision } : null,
    agente: {
      codigo,
      estado: codigo === null ? sinAgente : final ? 'hecho' : 'en_curso',
      indice: indiceAgente,
    },
    acciones,
    libres: [...libres].map(([nombre, casilla]) => ({ nombre, casilla })),
    salida: estadoSalida(final, codigo !== null),
    final,
    bloqueo,
  }
}
