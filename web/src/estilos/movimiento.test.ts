import { describe, expect, it } from 'vitest'

import { SALIDA_MS } from '../api/ritmo.ts'
import variables from './variables.css?raw'

const HOJAS = import.meta.glob<string>('../**/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const PERMITIDO = '@media (prefers-reduced-motion: no-preference)'
/** El mismo permiso y además solo en pantalla: al imprimir no corre. */
const EN_PANTALLA = '@media screen and (prefers-reduced-motion: no-preference)'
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
      const permitida = bloques.some((b) => b.startsWith(PERMITIDO) || b.startsWith(EN_PANTALLA))
      if (MUEVE.test(trozo) && !permitida) malas.push(trozo)
      if (caracter === '}') bloques.pop()
    }
  }
  return malas
}

const hoja = (archivo: string) => HOJAS[Object.keys(HOJAS).find((r) => r.endsWith(archivo))!]!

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
    expect(hoja('/Puntos.module.css')).toMatch(/animation-play-state: var\(--marcha/)
    expect(hoja('/Conversacion.module.css')).toMatch(/\.pausado \{\s*--marcha: paused;/)
  })

  it('las secciones del inicio se aclaran al bajar solo en pantalla y donde hay view()', () => {
    const css = hoja('/Seccion.module.css')
    expect(css).toContain(EN_PANTALLA)
    expect(css).toContain('@supports (animation-timeline: view())')
    expect(css).toContain('animation-range: entry 0px entry var(--tramo-asomo);')
    expect(variables).toContain('--tramo-asomo: 110px;')
  })

  it('la página no anima la entrada de lo que ya trae la suya', () => {
    expect(hoja('/Relevo.module.css')).toMatch(
      /\.entra:has\(\[data-entrada-propia\]\) \{\s*animation: none;/,
    )
  })

  it('la hoja técnica entra a la par de la portada', () => {
    for (const archivo of ['/Portada.module.css', '/HojaTecnica.module.css']) {
      expect(hoja(archivo)).toContain(
        'animation: entra var(--duracion-portada) var(--curva-suave) backwards;',
      )
    }
  })

  it('la sección citada se enciende sin cambiar su resaltado de reposo', () => {
    const css = hoja('/DocumentoLineamientos.module.css')
    expect(css).toContain('animation: cita var(--duracion-cita) ease-out var(--demora-cita) both;')
    expect(css).toMatch(/100% \{\s*background: var\(--color-consulta\);/)
  })

  it('reconoce lo que queda fuera del bloque', () => {
    const css = `.a { transition: color 1s; }
      ${PERMITIDO} { @media (min-width: 1px) { .b { animation: x 1s } } }
      ${EN_PANTALLA} { @supports (animation-timeline: view()) { .d { animation: x linear } } }
      .c { animation-name: y }`
    expect(sueltas(css)).toEqual(['transition: color 1s', 'animation-name: y'])
  })

  it.each(Object.entries(HOJAS))('%s no mueve nada con menos movimiento', (_, css) => {
    expect(sueltas(css)).toEqual([])
  })
})
