import { afterEach, describe, expect, it, vi } from 'vitest'

import { mostrarSeccion, traerALaVista, traerMientrasSeAbre } from './desplazar.ts'

/** Un panel de 400 px con algo dentro. jsdom no mide: la posición es la dada menos lo desplazado. */
function enPanel({ arriba, alto, desplazado = 0 }: Record<string, number>) {
  const panel = document.createElement('div')
  panel.style.overflowY = 'auto'
  panel.style.scrollPaddingTop = '16px'
  const elemento = panel.appendChild(document.createElement('p'))
  document.body.append(panel)
  panel.scrollTop = desplazado
  panel.getBoundingClientRect = () => new DOMRect(0, 100, 0, 400)
  const medida = { alto: alto! }
  elemento.getBoundingClientRect = () =>
    new DOMRect(0, 100 + arriba! - panel.scrollTop, 0, medida.alto)
  return { panel, elemento, medida }
}

afterEach(() => document.body.replaceChildren())

describe('traerALaVista', () => {
  it.each([
    ['lo que ya se ve no mueve nada', { arriba: 50, alto: 40 }, 0],
    ['baja lo justo para verlo completo, con aire', { arriba: 500, alto: 40 }, 156],
    ['sube hasta su comienzo, con aire', { arriba: 100, alto: 40, desplazado: 300 }, 84],
    ['lo que no cabe queda desde su comienzo', { arriba: 500, alto: 900 }, 484],
  ])('%s', (_, medidas, esperado) => {
    const { panel, elemento } = enPanel(medidas)
    traerALaVista(elemento)
    expect(panel.scrollTop).toBe(esperado)
  })

  it('sin un panel que se desplace no mueve la página', () => {
    const mover = vi.fn()
    vi.stubGlobal('scrollTo', mover)
    vi.stubGlobal('scrollBy', mover)
    const suelto = document.body.appendChild(document.createElement('p'))
    suelto.getBoundingClientRect = () => new DOMRect(0, 5000, 0, 40)
    traerALaVista(suelto)
    expect(mover).not.toHaveBeenCalled()
    expect(document.documentElement.scrollTop).toBe(0)
  })
})

describe('traerMientrasSeAbre', () => {
  it('lo acompaña hasta que termina de abrirse, y después no mueve nada', () => {
    vi.useFakeTimers()
    const { panel, elemento, medida } = enPanel({ arriba: 390, alto: 0 })
    traerMientrasSeAbre(elemento, 100)
    medida.alto = 40
    vi.advanceTimersByTime(50)
    expect(panel.scrollTop).toBe(46)
    vi.advanceTimersByTime(100)
    medida.alto = 90
    vi.advanceTimersByTime(100)
    expect(panel.scrollTop).toBe(46)
  })

  it('no mueve a quien ya está leyendo otra parte', () => {
    vi.useFakeTimers()
    const { panel, elemento } = enPanel({ arriba: 900, alto: 40 })
    traerMientrasSeAbre(elemento, 100)
    vi.advanceTimersByTime(100)
    expect(panel.scrollTop).toBe(0)
  })
})

describe('mostrarSeccion', () => {
  const llegar = (transform: string, arriba = 0) => {
    const mostrada = vi.fn()
    const corregir = vi.fn()
    vi.stubGlobal('scrollBy', corregir)
    // jsdom no la trae: solo lo que se le pide, cuánto baja.
    vi.stubGlobal(
      'DOMMatrixReadOnly',
      class {
        m42: number
        constructor(matriz: string) {
          this.m42 = Number(/([\d.]+)\)$/.exec(matriz)![1])
        }
      },
    )
    const pagina = document.body.appendChild(document.createElement('div'))
    pagina.style.transform = transform
    const seccion = pagina.appendChild(document.createElement('section'))
    seccion.scrollIntoView = mostrada
    seccion.getBoundingClientRect = () => new DOMRect(0, arriba, 0, 100)
    mostrarSeccion(seccion)
    expect(mostrada).toHaveBeenCalledOnce()
    return corregir
  }

  it('con la página quieta basta con llevarla', () => {
    expect(llegar('')).not.toHaveBeenCalled()
  })

  it('si la página todavía sube, descuenta lo que le falta', () => {
    expect(llegar('matrix(1, 0, 0, 1, 0, 10)')).toHaveBeenCalledExactlyOnceWith({
      top: -10,
      behavior: 'instant',
    })
  })

  it('si la página no alcanzó a bajar tanto, no la devuelve', () => {
    expect(llegar('matrix(1, 0, 0, 1, 0, 10)', 300)).not.toHaveBeenCalled()
  })
})
