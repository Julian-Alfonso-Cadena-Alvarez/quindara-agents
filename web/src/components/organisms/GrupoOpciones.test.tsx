import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { GrupoOpciones } from './GrupoOpciones.tsx'

const opciones = ['Uno', 'Dos', 'Tres'].map((titulo, valor) => ({ valor, titulo }))

const grupo = (elegida: number) => (
  <GrupoOpciones titulo="Quién" opciones={opciones} elegida={elegida} onElegir={() => {}} />
)

afterEach(() => {
  ancho = 200
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** Una fila de `ancho` px con fichas de 100: jsdom no mide nada. */
let ancho = 200
function medidas() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.tagName !== 'LABEL') return new DOMRect(0, 0, ancho, 0)
    const fila = this.parentElement!
    return new DOMRect([...fila.children].indexOf(this) * 100 - fila.scrollLeft, 0, 100, 0)
  })
}

const filaDe = (nombre: string) =>
  screen.getByRole('radio', { name: nombre }).closest('label')!.parentElement!

it('trae la elegida a la vista moviendo solo su fila', () => {
  medidas()
  const dePagina = vi.fn()
  vi.stubGlobal('scrollTo', dePagina)
  vi.stubGlobal('scrollBy', dePagina)
  const { rerender } = render(grupo(2))
  const fila = filaDe('Tres')
  expect(fila.scrollLeft).toBe(100)
  rerender(grupo(0))
  expect(fila.scrollLeft).toBe(0)
  rerender(grupo(1))
  expect(fila.scrollLeft).toBe(0)
  expect(dePagina).not.toHaveBeenCalled()
})

it('la vuelve a traer si cambian las medidas, y deja de mirarlas al desmontar', () => {
  let cambiar = () => {}
  const soltar = vi.fn()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(avisar: () => void) {
        cambiar = avisar
      }
      observe() {}
      disconnect = soltar
    },
  )
  medidas()
  const { unmount } = render(grupo(2))
  const fila = filaDe('Tres')
  ancho = 150
  cambiar()
  expect(fila.scrollLeft).toBe(150)
  unmount()
  expect(soltar).toHaveBeenCalled()
})

it.each(['fichas', 'segmentos'] as const)('el título da nombre al grupo, con %s', (variante) => {
  render(
    <GrupoOpciones
      titulo="Quién"
      variante={variante}
      opciones={opciones}
      elegida={0}
      onElegir={() => {}}
    />,
  )
  expect(screen.getByRole('group', { name: 'Quién' })).toBeInTheDocument()
})

it.each(['fichas', 'segmentos'] as const)('la elegida se marca sin depender de :has(), con %s', (variante) => {
  const dos = (elegida: number) => (
    <GrupoOpciones
      titulo="Quién"
      variante={variante}
      opciones={opciones.slice(0, 2)}
      elegida={elegida}
      onElegir={() => {}}
    />
  )
  const marcadas = () =>
    [...document.querySelectorAll('label[class*="elegida"]')].map((e) => e.textContent?.trim())
  const { rerender } = render(dos(0))
  expect(marcadas()).toEqual(['Uno'])
  expect(filaDe('Uno').className).not.toMatch(/enSegunda/)
  rerender(dos(1))
  expect(marcadas()).toEqual(['Dos'])
  // El fondo que se desliza solo existe con segmentos.
  expect(/enSegunda/.test(filaDe('Dos').className)).toBe(variante === 'segmentos')
})
