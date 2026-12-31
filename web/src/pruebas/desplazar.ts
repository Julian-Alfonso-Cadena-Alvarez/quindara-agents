import { act, fireEvent } from '@testing-library/react'
import { onTestFinished, vi } from 'vitest'

/** Con `medirHilo`, el `scrollTop` de un hilo que llegó al final. */
export const HILO_AL_FINAL = 600

/** jsdom no calcula medidas: 1000 px de hilo en una ventana de 400, con los mensajes cerca del final. */
export function medirHilo() {
  const alto = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(1000)
  const ventana = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
  const medida = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
  medida.mockImplementation(function (this: HTMLElement) {
    return new DOMRect(0, 'mensaje' in this.dataset ? 900 - elHilo().scrollTop : 0, 0, 0)
  })
  onTestFinished(() => {
    medida.mockRestore()
    alto.mockRestore()
    ventana.mockRestore()
  })
}

/** El único elemento que se desplaza al conversar. */
export const elHilo = () => document.querySelector<HTMLElement>('[class*="hilo"]')!

/** La persona mueve el hilo hasta ahí. */
export function desplazar(hilo: HTMLElement, scrollTop: number) {
  act(() => {
    hilo.scrollTop = scrollTop
    fireEvent.scroll(hilo)
  })
}

/** Nada de lo que sigue al chat puede mover la página. Devuelve quien lo delata. */
export function vigilarPagina() {
  const mover = vi.fn()
  vi.stubGlobal('scrollTo', mover)
  vi.stubGlobal('scrollBy', mover)
  HTMLElement.prototype.scrollIntoView = mover
  onTestFinished(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  })
  return mover
}
