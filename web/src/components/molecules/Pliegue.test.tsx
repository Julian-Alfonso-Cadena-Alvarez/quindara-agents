import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { SALIDA_MS } from '../../api/ritmo.ts'
import { Pliegue } from './Pliegue.tsx'

const de = (abierto: boolean) => (
  <Pliegue id="plano" abierto={abierto}>
    <button type="button">Paso</button>
  </Pliegue>
)
const pliegue = () => document.getElementById('plano')!
const paso = () => screen.queryByText('Paso')

afterEach(() => vi.useRealTimers())

it('al cerrar conserva el contenido, inerte, hasta que se pliega', () => {
  vi.useFakeTimers()
  const { rerender } = render(de(true))
  rerender(de(false))
  expect(pliegue()).toHaveAttribute('inert')
  act(() => vi.advanceTimersByTime(SALIDA_MS.pliegue - 1))
  expect(paso()).toBeInTheDocument()
  act(() => vi.advanceTimersByTime(1))
  expect(paso()).toBeNull()
  expect(pliegue()).toHaveAttribute('inert')
})

it('lo que está abierto al montar no se anima', () => {
  render(de(true))
  // Sin un estado cerrado previo no hay transición: nace abierto y con su contenido.
  expect(pliegue().className).toMatch(/abierto/)
  expect(pliegue()).not.toHaveAttribute('inert')
  expect(paso()).toBeInTheDocument()
})

it('lo que nace cerrado no monta su contenido, y al abrirlo está de una vez', () => {
  const { rerender } = render(de(false))
  expect(paso()).toBeNull()
  rerender(de(true))
  expect(paso()).toBeInTheDocument()
  expect(pliegue()).not.toHaveAttribute('inert')
})
