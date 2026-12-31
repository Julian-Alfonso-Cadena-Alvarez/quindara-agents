import { act, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import { SALIDA_MS } from '../../api/ritmo.ts'
import { Fundido } from './Fundido.tsx'

beforeEach(() => {
  vi.useFakeTimers()
})

const pasa = (ms: number) => act(() => vi.advanceTimersByTime(ms))

/** El árbol con `clave` y su letra: A, B o C. */
const de = (clave: string) => (
  <Fundido clave={clave}>
    <p>{clave.toUpperCase()}</p>
  </Fundido>
)
const capa = (letra: string) => screen.queryByText(letra)?.parentElement
const capas = () => [...document.querySelectorAll('p')].map((e) => e.textContent)

it('el anterior queda debajo, oculto para lectores', () => {
  const { rerender } = render(de('a'))
  expect(capa('A')).not.toHaveAttribute('aria-hidden')
  rerender(de('b'))
  expect(capas()).toEqual(['A', 'B'])
  expect(capa('A')).toHaveAttribute('aria-hidden', 'true')
  expect(capa('B')).not.toHaveAttribute('aria-hidden')
  pasa(SALIDA_MS.agente - 1)
  expect(capas()).toEqual(['A', 'B'])
  pasa(1)
  expect(capas()).toEqual(['B'])
  expect(vi.getTimerCount()).toBe(0)
})

it('un cambio a mitad del cruce espera a que termine: nunca hay más de un anterior', () => {
  const { rerender } = render(de('a'))
  rerender(de('b'))
  const nodo = capa('B')
  pasa(200)
  rerender(de('c'))
  rerender(de('d'))
  expect(capas()).toEqual(['A', 'B'])
  pasa(SALIDA_MS.agente - 200)
  expect(capas()).toEqual(['B', 'D'])
  // El mismo nodo: si se montara otra vez, parpadearía.
  expect(capa('B')).toBe(nodo)
  expect(capa('B')).toHaveAttribute('aria-hidden', 'true')
  pasa(SALIDA_MS.agente)
  expect(capas()).toEqual(['D'])
})

it('volver al anterior a mitad del cruce lo devuelve desde donde iba', () => {
  const { rerender } = render(de('a'))
  const nodo = capa('A')
  rerender(de('b'))
  pasa(200)
  rerender(de('a'))
  expect(capa('A')).toBe(nodo)
  expect(capa('A')).not.toHaveAttribute('aria-hidden')
  expect(capa('B')).toHaveAttribute('aria-hidden', 'true')
  pasa(SALIDA_MS.agente)
  expect(capas()).toEqual(['A'])
})

it('con la misma clave pinta lo nuevo sin fundir', () => {
  const { rerender } = render(<Fundido clave="a">uno</Fundido>)
  rerender(<Fundido clave="a">dos</Fundido>)
  expect(screen.getByText('dos')).toBeInTheDocument()
  expect(screen.queryByText('uno')).toBeNull()
})

it('con menos movimiento solo queda el nuevo', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const { rerender } = render(de('a'))
  rerender(de('b'))
  expect(capas()).toEqual(['B'])
  expect(vi.getTimerCount()).toBe(0)
})
