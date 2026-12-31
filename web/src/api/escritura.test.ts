import { describe, expect, it } from 'vitest'

import { guionPregunta, guionRespuesta, separarPalabras, visiblesEn, type Guion } from './escritura.ts'
import { RITMO } from './ritmo.ts'

const RESPUESTA =
  'Tienes dos créditos.\n\nTu saldo es de $ 4.689.244, la cuota de $ 334.946 vence el 2 de enero de 2027.  '

function esValido(texto: string, { cortes, duracionMs }: Guion) {
  for (let i = 1; i < cortes.length; i++) {
    expect(cortes[i].ms).toBeGreaterThan(cortes[i - 1].ms)
    expect(cortes[i].hasta).toBeGreaterThan(cortes[i - 1].hasta)
  }
  expect(cortes.at(-1)?.hasta).toBe(texto.length)
  expect(duracionMs).toBeGreaterThanOrEqual(cortes.at(-1)!.ms)
}

describe('guionPregunta', () => {
  it('una pregunta aparece completa y espera antes de enviarse', () => {
    const guion = guionPregunta('¿Cuánto debo?')
    expect(visiblesEn(guion, 0)).toBe('¿Cuánto debo?'.length)
    expect(guion.duracionMs).toBe(260)
  })

  it('una pregunta larga no tarda más', () => {
    expect(guionPregunta('palabra '.repeat(100)).duracionMs).toBe(RITMO.antesDeEnviarMs)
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
      const cifras = separarPalabras(texto).filter((p) => p.cifra)
      expect(cifras).toHaveLength(3)
      for (const { hasta } of guionRespuesta(texto).cortes) {
        for (const { texto: cifra, desde } of cifras) {
          expect(hasta <= desde || hasta >= desde + cifra.length).toBe(true)
        }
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

it('separarPalabras conserva el texto y deja cada cifra en una sola pieza', () => {
  const palabras = separarPalabras(RESPUESTA)
  expect(palabras.map((p) => p.texto).join('')).toBe(RESPUESTA)
  for (const { texto, desde } of palabras) expect(RESPUESTA.startsWith(texto, desde)).toBe(true)
  expect(palabras.filter((p) => p.cifra).map((p) => p.texto)).toEqual([
    '$ 4.689.244',
    '$ 334.946',
    '2 de enero de 2027',
  ])
  expect(palabras.slice(0, 4).map((p) => p.texto)).toEqual(['Tienes ', 'dos ', 'créditos.\n\n', 'Tu '])
})
