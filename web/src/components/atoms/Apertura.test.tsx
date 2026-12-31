import { act, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { Apertura } from './Apertura.tsx'

const de = (anima: boolean) => (
  <Apertura anima={anima}>
    <p>Aviso</p>
  </Apertura>
)
/** jsdom no conoce las animaciones y React escucha entonces el nombre antiguo del evento. */
const termina = (e: Element) =>
  act(() => void e.dispatchEvent(new Event('webkitAnimationEnd', { bubbles: true })))
const abriendo = () => document.querySelector('[class*="abre"]')

it('lo que llega se abre y, al terminar, ya no recorta lo que tiene dentro', () => {
  render(de(true))
  expect(abriendo()).toContainElement(screen.getByText('Aviso'))
  // La animación de algo que está dentro no la termina.
  termina(screen.getByText('Aviso'))
  expect(abriendo()).not.toBeNull()
  termina(abriendo()!)
  expect(abriendo()).toBeNull()
  expect(screen.getByText('Aviso')).toBeInTheDocument()
})

it('lo que ya estaba no se abre después', () => {
  const { rerender } = render(de(false))
  rerender(de(true))
  expect(abriendo()).toBeNull()
})

it('si deja de animar a mitad de camino queda abierta', () => {
  const { rerender } = render(de(true))
  rerender(de(false))
  expect(abriendo()).toBeNull()
  rerender(de(true))
  expect(abriendo()).toBeNull()
})
