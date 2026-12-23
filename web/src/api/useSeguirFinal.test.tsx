import { fireEvent, render } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import { useSeguirFinal } from './useSeguirFinal.ts'

const bajar = vi.fn()

function Sonda({ cambio, activo = true, corrida = 1 }: { cambio: number; activo?: boolean; corrida?: number }) {
  const final = useSeguirFinal(cambio, activo, corrida)
  return <div ref={final} />
}

/** La persona mueve la página: a qué altura queda y cuánto falta para ver el final. */
function mover(scrollY: number, falta: number) {
  vi.stubGlobal('scrollY', scrollY)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 0, window.innerHeight + falta),
  )
  fireEvent.scroll(window)
}

beforeEach(() => {
  bajar.mockReset()
  HTMLElement.prototype.scrollIntoView = bajar
})

it('baja con cada cambio, pero no si la persona subió a leer', () => {
  const { rerender } = render(<Sonda cambio={1} />)
  expect(bajar).toHaveBeenCalledTimes(1)
  mover(900, 0)
  rerender(<Sonda cambio={2} />)
  expect(bajar).toHaveBeenCalledTimes(2)

  mover(700, 200)
  rerender(<Sonda cambio={3} />)
  expect(bajar).toHaveBeenCalledTimes(2)
  // Bajar un poco, sin llegar al final, sigue siendo leer.
  mover(750, 150)
  rerender(<Sonda cambio={4} />)
  expect(bajar).toHaveBeenCalledTimes(2)

  mover(900, 0)
  rerender(<Sonda cambio={5} />)
  expect(bajar).toHaveBeenCalledTimes(3)
})

it('al empezar de nuevo vuelve a seguir y, terminada, no mueve nada', () => {
  const { rerender } = render(<Sonda cambio={1} />)
  mover(900, 0)
  mover(700, 200)
  rerender(<Sonda cambio={2} corrida={2} />)
  expect(bajar).toHaveBeenCalledTimes(2)
  rerender(<Sonda cambio={3} corrida={2} activo={false} />)
  expect(bajar).toHaveBeenCalledTimes(2)
})
