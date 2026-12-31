import { describe, expect, it } from 'vitest'

import { enlaceDemo, enlaceEnVivo, enlaceSeccion, enteroDe, paginaDe, pideEnVivo } from './rutas.ts'

describe('rutas', () => {
  it.each([
    ['/', 'inicio'],
    ['/demo', 'demo'],
    ['/demo/', 'demo'],
    ['/Demo', null],
    ['/lineamientos', 'lineamientos'],
    ['/demo/otra', null],
    ['/recordings/a.json', null],
  ])('%s es %s', (ruta, pagina) => expect(paginaDe(ruta)).toBe(pagina))

  it('arma el enlace a una persona y a una pregunta', () => {
    expect(enlaceDemo(2)).toBe('/demo?persona=2')
    expect(enlaceDemo(2, 4)).toBe('/demo?persona=2&pregunta=4')
  })

  it('arma el enlace al chat en vivo, con o sin persona', () => {
    expect(enlaceEnVivo()).toBe('/demo?modo=en-vivo')
    expect(enlaceEnVivo(2)).toBe('/demo?persona=2&modo=en-vivo')
  })

  it('solo `en-vivo` pide el chat en vivo', () => {
    const pide = (busqueda: string) => pideEnVivo(new URLSearchParams(busqueda))
    expect(pide('modo=en-vivo')).toBe(true)
    for (const otro of ['', 'modo=', 'modo=otro', 'modo=en_vivo', 'modo=EN-VIVO']) {
      expect(pide(otro)).toBe(false)
    }
  })

  it('el enlace a una sección lleva documento y ancla', () => {
    expect(enlaceSeccion('pqrs', 'tiempo-de-respuesta')).toBe(
      '/lineamientos#pqrs/tiempo-de-respuesta',
    )
  })

  it('solo acepta enteros positivos', () => {
    const leer = (valor: string) => enteroDe(new URLSearchParams({ n: valor }), 'n')
    expect(leer('12')).toBe(12)
    for (const malo of ['', '0', '-1', '1.5', '1e3', ' 1', 'x']) expect(leer(malo)).toBeNull()
    expect(enteroDe(new URLSearchParams(), 'n')).toBeNull()
  })
})
