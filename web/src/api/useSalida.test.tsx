import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import { useSalida } from './useSalida.ts'

beforeEach(() => {
  vi.useFakeTimers()
})

const pasa = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const montar = (presente: boolean) =>
  renderHook((esta: boolean) => useSalida(esta, 300), { initialProps: presente })

it('sigue mientras dura la salida y después se va', () => {
  const { result, rerender } = montar(false)
  expect(result.current).toBe(false)
  rerender(true)
  expect(result.current).toBe(true)
  rerender(false)
  pasa(299)
  expect(result.current).toBe(true)
  pasa(1)
  expect(result.current).toBe(false)
})

it('si vuelve a mitad de la salida se queda, y la siguiente dura completa', () => {
  const { result, rerender } = montar(true)
  rerender(false)
  pasa(200)
  rerender(true)
  pasa(500)
  expect(result.current).toBe(true)
  rerender(false)
  pasa(299)
  expect(result.current).toBe(true)
  pasa(1)
  expect(result.current).toBe(false)
})

it('con menos movimiento se va de inmediato', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const { result, rerender } = montar(true)
  rerender(false)
  expect(result.current).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
})
