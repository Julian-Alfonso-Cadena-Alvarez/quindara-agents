import { separarCifras, type Trozo } from '../contenido/cifras.ts'
import { RITMO } from './ritmo.ts'

/** Desde `ms` se ven los primeros `hasta` caracteres. */
export interface Corte {
  ms: number
  hasta: number
}

/** Cuánto texto se ve en cada momento, a velocidad 1. */
export interface Guion {
  /** En orden; el último muestra todo el texto. */
  cortes: readonly Corte[]
  /** Puede ser mayor que el último corte: el texto espera completo antes de seguir. */
  duracionMs: number
}

/** Variación fija: la escritura no suena a máquina y cada reproducción es igual. */
const VARIACION_GRUPOS = [1, 0.7, 1.25, 0.8, 1.3]
const PALABRAS_POR_GRUPO = [2, 3, 2, 4, 3]

const alternar = (lista: readonly number[], i: number) => lista[i % lista.length]

/** Reparte el tiempo según el peso de cada parte; `finales` son sus posiciones en el texto. */
function repartir(
  finales: readonly number[],
  pesos: readonly number[],
  promedioMs: number,
  maximoMs: number,
): Corte[] {
  const suma = pesos.reduce((a, b) => a + b, 0)
  const total = Math.min(promedioMs * finales.length, maximoMs)
  let acumulado = 0
  return finales.map((hasta, i) => {
    acumulado += pesos[i]
    return { ms: suma > 0 ? (acumulado / suma) * total : 0, hasta }
  })
}

/** Aparece completa: solo espera antes de enviarse. */
export function guionPregunta(texto: string, ritmo = RITMO): Guion {
  return { cortes: [{ ms: 0, hasta: texto.length }], duracionMs: ritmo.antesDeEnviarMs }
}

/** Dónde termina cada palabra, sin contar los espacios que hay dentro de un monto o una fecha. */
function finalesDePalabra(texto: string): number[] {
  const finales = new Set(
    Array.from(texto.matchAll(/\S+/g), (palabra) => palabra.index + palabra[0].length),
  )
  let inicio = 0
  for (const { texto: trozo, cifra } of separarCifras(texto)) {
    const fin = inicio + trozo.length
    if (cifra) for (let i = inicio + 1; i < fin; i++) finales.delete(i)
    inicio = fin
  }
  return [...finales]
}

/** Por grupos de palabras. Un monto o una fecha cuenta como una palabra y sale entero. */
export function guionRespuesta(texto: string, ritmo = RITMO): Guion {
  const palabras = finalesDePalabra(texto)
  const finales: number[] = []
  for (let i = -1; i < palabras.length - 1; ) {
    i = Math.min(i + alternar(PALABRAS_POR_GRUPO, finales.length), palabras.length - 1)
    finales.push(palabras[i])
  }
  // Lo que quede después de la última palabra son espacios.
  if (finales.length > 0) finales[finales.length - 1] = texto.length
  const pesos = finales.map((_, i) => alternar(VARIACION_GRUPOS, i))
  const cortes = repartir(finales, pesos, ritmo.grupoMs, ritmo.respuestaMaximaMs)
  return { cortes, duracionMs: cortes.at(-1)?.ms ?? 0 }
}

/** Cuántos caracteres se ven en el momento `ms`. */
export function visiblesEn({ cortes }: Guion, ms: number): number {
  return cortes.findLast((corte) => corte.ms <= ms)?.hasta ?? 0
}

export interface Palabra extends Trozo {
  /** Dónde empieza en el texto. */
  desde: number
}

/**
 * Cada palabra con los espacios que la siguen; un monto o una fecha es una sola. Unidas son siempre
 * el texto recibido.
 */
export function separarPalabras(texto: string): Palabra[] {
  let desde = 0
  return separarCifras(texto).flatMap(({ texto: trozo, cifra }) => {
    const partes = cifra ? [trozo] : (trozo.match(/\s*\S+\s*|\s+/g) ?? [])
    return partes.map((parte) => {
      const palabra = { texto: parte, cifra, desde }
      desde += parte.length
      return palabra
    })
  })
}
