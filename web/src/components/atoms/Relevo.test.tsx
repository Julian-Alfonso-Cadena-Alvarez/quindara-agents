import { act, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'

import { Relevo } from './Relevo.tsx'

beforeEach(() => {
  vi.useFakeTimers()
})

const pasa = (ms: number) => act(() => vi.advanceTimersByTime(ms))

/** El árbol con `clave` y su letra: A, B o C. */
const de = (clave: string) => (
  <Relevo clave={clave}>
    <p>{clave.toUpperCase()}</p>
  </Relevo>
)

/** Guarda estado propio: si se vuelve a montar, lo pierde. */
function Contador() {
  const [veces, setVeces] = useState(0)
  return <button onClick={() => setVeces(veces + 1)}>veces: {veces}</button>
}

it('lo anterior sale antes de que entre lo nuevo', () => {
  const { rerender } = render(de('a'))
  rerender(de('b'))
  expect(screen.getByText('A').parentElement).toHaveAttribute('inert')
  expect(screen.queryByText('B')).toBeNull()
  pasa(130)
  expect(screen.queryByText('A')).toBeNull()
  expect(screen.getByText('B')).toBeInTheDocument()
  expect(screen.getByText('B').parentElement).not.toHaveAttribute('inert')
})

it('varios cambios seguidos dejan solo el último', () => {
  const { rerender } = render(de('a'))
  rerender(de('b'))
  pasa(50)
  expect(screen.queryByText('B')).toBeNull()
  rerender(de('c'))
  pasa(50)
  expect(screen.getByText('A')).toBeInTheDocument()
  pasa(30)
  expect(screen.getByText('C')).toBeInTheDocument()
  expect(screen.queryByText('A')).toBeNull()
  expect(screen.queryByText('B')).toBeNull()
})

it('volver al que salía lo deja donde estaba', () => {
  const contador = (clave: string) => (
    <Relevo clave={clave}>{clave === 'a' ? <Contador /> : <p>B</p>}</Relevo>
  )
  const { rerender } = render(contador('a'))
  act(() => screen.getByRole('button').click())
  rerender(contador('b'))
  pasa(50)
  rerender(contador('a'))
  expect(screen.getByRole('button')).toHaveTextContent('veces: 1')
  expect(screen.getByRole('button').parentElement).not.toHaveAttribute('inert')
  pasa(500)
  expect(screen.getByRole('button')).toHaveTextContent('veces: 1')
  expect(screen.queryByText('B')).toBeNull()
})

it('volver al que salía no repite su entrada; el siguiente sí entra', () => {
  const caja = (letra: string) => screen.getByText(letra).parentElement!
  const { rerender } = render(de('a'))
  expect(caja('A').className).toMatch(/entra/)
  rerender(de('b'))
  pasa(50)
  rerender(de('a'))
  expect(caja('A').className).toMatch(/vuelve/)
  expect(caja('A').className).not.toMatch(/entra|sale/)
  pasa(500)
  expect(caja('A').className).not.toMatch(/entra/)
  rerender(de('b'))
  expect(caja('A').className).toMatch(/sale/)
  pasa(130)
  expect(caja('B').className).toMatch(/entra/)
})

it('con la misma clave pinta lo nuevo de inmediato', () => {
  const texto = (contenido: string) => (
    <Relevo clave="a">
      <p>{contenido}</p>
    </Relevo>
  )
  const { rerender } = render(texto('uno'))
  rerender(texto('dos'))
  expect(screen.getByText('dos')).toBeInTheDocument()
  expect(screen.queryByText('uno')).toBeNull()
  // Y al salir sale lo último que se pintó.
  rerender(de('b'))
  expect(screen.getByText('dos')).toBeInTheDocument()
})

it('con menos movimiento cambia de una vez', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const { rerender } = render(de('a'))
  rerender(de('b'))
  expect(screen.queryByText('A')).toBeNull()
  expect(screen.getByText('B').parentElement).not.toHaveAttribute('inert')
  expect(vi.getTimerCount()).toBe(0)
})

it('al desmontar no deja temporizadores', () => {
  const { rerender, unmount } = render(de('a'))
  rerender(de('b'))
  expect(vi.getTimerCount()).toBe(1)
  unmount()
  expect(vi.getTimerCount()).toBe(0)
})

it('suma la clase que le den a su envoltorio', () => {
  render(
    <Relevo clave="a" className="columna">
      <p>A</p>
    </Relevo>,
  )
  expect(screen.getByText('A').parentElement).toHaveClass('columna')
})
