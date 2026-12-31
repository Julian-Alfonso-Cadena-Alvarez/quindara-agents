import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { useSinSalto } from './useSinSalto.ts'

function Sonda({ clave }: { clave: number }) {
  const sinSalto = useSinSalto(clave)
  return <button onClick={(evento) => sinSalto(evento.currentTarget)}>Tocar</button>
}

it('si algo se cierra más arriba, lo tocado queda donde estaba', () => {
  const mover = vi.fn()
  vi.stubGlobal('scrollBy', mover)
  let alto = 400
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, alto, 0, 0),
  )
  const { rerender } = render(<Sonda clave={1} />)
  fireEvent.click(screen.getByRole('button'))
  alto = -300
  rerender(<Sonda clave={2} />)
  expect(mover).toHaveBeenCalledExactlyOnceWith(0, -700)
  // Un cambio que la persona no pidió no mueve la página.
  alto = 900
  rerender(<Sonda clave={3} />)
  expect(mover).toHaveBeenCalledOnce()
})
