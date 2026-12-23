import { describe, expect, it } from 'vitest'

import { separarCifras } from '../contenido/cifras.ts'
import { dividirTrozos, guionPregunta, guionRespuesta, visiblesEn, type Guion } from './escritura.ts'
import { RITMO } from './ritmo.ts'

const RESPUESTA =
  'Tienes dos créditos.\n\nTu saldo es de $ 4.689.244, la cuota de $ 334.946 vence el 2 de enero de 2027.  '

/** El texto que se ve en cada corte. */
const cuadros = (texto: string, { cortes }: Guion) => cortes.map((c) => texto.slice(0, c.hasta))

function esValido(texto: string, { cortes, duracionMs }: Guion) {
  for (let i = 1; i < cortes.length; i++) {
    expect(cortes[i].ms).toBeGreaterThan(cortes[i - 1].ms)
    expect(cortes[i].hasta).toBeGreaterThan(cortes[i - 1].hasta)
  }
  expect(cortes.at(-1)?.hasta).toBe(texto.length)
  expect(duracionMs).toBeGreaterThanOrEqual(cortes.at(-1)!.ms)
}

describe('guionPregunta', () => {
  it('va letra por letra, con cadencia desigual, y espera antes de enviar', () => {
    const texto = '¿Cuánto debo?'
    const guion = guionPregunta(texto)
    esValido(texto, guion)
    expect(guion.cortes).toHaveLength(texto.length)
    const intervalos = guion.cortes.map((c, i) => Math.round(c.ms - (guion.cortes[i - 1]?.ms ?? 0)))
    expect(new Set(intervalos).size).toBeGreaterThan(3)
    expect(guion.duracionMs).toBeCloseTo(texto.length * RITMO.letraMs + RITMO.antesDeEnviarMs)
  })

  it('una pregunta larga no pasa del máximo', () => {
    const { duracionMs } = guionPregunta('palabra '.repeat(100))
    expect(duracionMs).toBeCloseTo(RITMO.preguntaMaximaMs + RITMO.antesDeEnviarMs)
  })

  it('no parte un emoji', () => {
    expect(cuadros('a😀b', guionPregunta('a😀b'))).toEqual(['a', 'a😀', 'a😀b'])
  })
})

describe('guionRespuesta', () => {
  it('va por grupos de palabras enteras', () => {
    const guion = guionRespuesta(RESPUESTA)
    esValido(RESPUESTA, guion)
    expect(guion.cortes.length).toBeLessThan(RESPUESTA.split(/\s+/).length / 2)
    for (const { hasta } of guion.cortes) expect(RESPUESTA.slice(hasta)).toMatch(/^(\s|$)/)
  })

  it('un monto o una fecha sale entero, donde sea que caiga', () => {
    // Palabras de más al comienzo corren los cortes por todas las posiciones.
    for (let n = 0; n < 15; n++) {
      const texto = 'x '.repeat(n) + RESPUESTA
      const trozos = separarCifras(texto)
      const cifras = trozos.filter((t) => t.cifra).map((t) => t.texto)
      for (const { hasta } of guionRespuesta(texto).cortes) {
        const vistas = dividirTrozos(trozos, hasta).vistos.filter((t) => t.cifra)
        expect(vistas.map((t) => t.texto)).toEqual(cifras.slice(0, vistas.length))
      }
    }
  })

  it('una respuesta larga no pasa del máximo y una vacía no tarda', () => {
    expect(guionRespuesta('palabra '.repeat(900)).duracionMs).toBeCloseTo(RITMO.respuestaMaximaMs)
    expect(guionRespuesta('')).toEqual({ cortes: [], duracionMs: 0 })
    expect(guionRespuesta(' \n').duracionMs).toBe(0)
  })
})

it('visiblesEn dice cuánto se ve en cada momento', () => {
  const guion = { cortes: [{ ms: 10, hasta: 2 }, { ms: 20, hasta: 5 }], duracionMs: 30 }
  expect([0, 9, 10, 19, 20, 99].map((ms) => visiblesEn(guion, ms))).toEqual([0, 0, 2, 2, 5, 5])
})

it('dividirTrozos conserva el texto y el estilo de cada parte', () => {
  const trozos = separarCifras(RESPUESTA)
  for (let i = 0; i <= RESPUESTA.length; i++) {
    const { vistos, faltan } = dividirTrozos(trozos, i)
    const unir = (lista: typeof vistos) => lista.map((t) => t.texto).join('')
    expect(unir(vistos)).toBe(RESPUESTA.slice(0, i))
    expect(unir(faltan)).toBe(RESPUESTA.slice(i))
  }
  expect(dividirTrozos(trozos, RESPUESTA.indexOf('$') + 11).vistos.at(-1)).toEqual({
    texto: '$ 4.689.244',
    cifra: true,
  })
})
