import { render } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import { desplazar } from '../pruebas/desplazar.ts'
import { useSeguirFinal } from './useSeguirFinal.ts'

const bajar = vi.fn()

function Sonda({ cambio, activo = true, corrida = 1 }: { cambio: number; activo?: boolean; corrida?: number }) {
  const final = useSeguirFinal(cambio, activo, corrida)
  return <div ref={final} />
}

beforeEach(() => {
  bajar.mockReset()
  HTMLElement.prototype.scrollIntoView = bajar
})

it('baja con cada cambio, pero no si la persona subió a leer', () => {
  const { rerender } = render(<Sonda cambio={1} />)
  expect(bajar).toHaveBeenCalledTimes(1)
  desplazar(900, 0)
  rerender(<Sonda cambio={2} />)
  expect(bajar).toHaveBeenCalledTimes(2)

  desplazar(700, 200)
  rerender(<Sonda cambio={3} />)
  expect(bajar).toHaveBeenCalledTimes(2)
  // Bajar un poco, sin llegar al final, sigue siendo leer.
  desplazar(750, 150)
  rerender(<Sonda cambio={4} />)
  expect(bajar).toHaveBeenCalledTimes(2)

  desplazar(900, 0)
  rerender(<Sonda cambio={5} />)
  expect(bajar).toHaveBeenCalledTimes(3)
})

it('al empezar de nuevo vuelve a seguir y, terminada, no mueve nada', () => {
  const { rerender } = render(<Sonda cambio={1} />)
  desplazar(900, 0)
  desplazar(700, 200)
  rerender(<Sonda cambio={2} corrida={2} />)
  expect(bajar).toHaveBeenCalledTimes(2)
  rerender(<Sonda cambio={3} corrida={2} activo={false} />)
  expect(bajar).toHaveBeenCalledTimes(2)
})
