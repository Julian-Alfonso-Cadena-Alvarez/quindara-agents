import { describe, expect, it } from 'vitest'

import { SALIDA_MS } from '../api/ritmo.ts'
import variables from './variables.css?raw'

const HOJAS = import.meta.glob<string>('../**/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const PERMITIDO = '@media (prefers-reduced-motion: no-preference)'
const MUEVE = /^(animation|transition)(-[a-z-]+)?\s*:/

/** Las declaraciones que mueven algo sin estar, ellas o un bloque que las contiene, en `PERMITIDO`. */
function sueltas(css: string): string[] {
  const bloques: string[] = []
  const malas: string[] = []
  let texto = ''
  for (const caracter of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (!'{};'.includes(caracter)) {
      texto += caracter
      continue
    }
    const trozo = texto.trim()
    texto = ''
    if (caracter === '{') bloques.push(trozo)
    else {
      if (MUEVE.test(trozo) && !bloques.some((b) => b.startsWith(PERMITIDO))) malas.push(trozo)
      if (caracter === '}') bloques.pop()
    }
  }
  return malas
}

describe('movimiento', () => {
  it.each([
    ['pantalla', 'salida'],
    ['pliegue', 'pliegue'],
    ['hoja', 'hoja'],
    ['agente', 'agente'],
    ['palabra', 'palabra'],
  ] as const)('la salida de %s dura lo mismo que --duracion-%s', (salida, variable) => {
    expect(variables).toContain(`--duracion-${variable}: ${SALIDA_MS[salida]}ms;`)
  })

  it('la pausa de la grabación detiene los puntos de la espera', () => {
    const de = (archivo: string) => HOJAS[Object.keys(HOJAS).find((r) => r.endsWith(archivo))!]
    expect(de('/Puntos.module.css')).toMatch(/animation-play-state: var\(--marcha/)
    expect(de('/Conversacion.module.css')).toMatch(/\.pausado \{\s*--marcha: paused;/)
  })

  it('reconoce lo que queda fuera del bloque', () => {
    const css = `.a { transition: color 1s; }
      ${PERMITIDO} { @media (min-width: 1px) { .b { animation: x 1s } } }
      .c { animation-name: y }`
    expect(sueltas(css)).toEqual(['transition: color 1s', 'animation-name: y'])
  })

  it.each(Object.entries(HOJAS))('%s no mueve nada con menos movimiento', (_, css) => {
    expect(sueltas(css)).toEqual([])
  })
})
