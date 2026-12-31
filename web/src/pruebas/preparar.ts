import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

/** De dónde vino el foco de cada diálogo abierto. */
const vinoDe = new WeakMap<HTMLDialogElement, Element | null>()

// jsdom no trae los diálogos modales. Solo lo que usa la página: el foco entra y vuelve, y `close`
// avisa después, no mientras se cierra. No bloquea lo de atrás.
HTMLDialogElement.prototype.showModal = function () {
  vinoDe.set(this, document.activeElement)
  this.open = true
  this.querySelector<HTMLElement>('button, a[href]')?.focus()
}
HTMLDialogElement.prototype.close = function () {
  if (!this.open) return
  this.open = false
  const antes = vinoDe.get(this)
  if (antes instanceof HTMLElement) antes.focus()
  queueMicrotask(() => this.dispatchEvent(new Event('close')))
}

// Ni desplazamiento de elementos: aquí llega de una vez.
Element.prototype.scrollTo = function (this: Element, opciones?: ScrollToOptions | number) {
  if (typeof opciones === 'object') this.scrollTop = opciones.top ?? this.scrollTop
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
