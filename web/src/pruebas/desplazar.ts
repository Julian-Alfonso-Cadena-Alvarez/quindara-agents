import { fireEvent } from '@testing-library/react'
import { onTestFinished, vi } from 'vitest'

/** La persona mueve la página: a qué altura queda y cuánto falta para ver el final. */
export function desplazar(scrollY: number, falta: number) {
  vi.stubGlobal('scrollY', scrollY)
  const medida = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
  medida.mockReturnValue(new DOMRect(0, 0, 0, window.innerHeight + falta))
  onTestFinished(() => medida.mockRestore())
  fireEvent.scroll(window)
}
