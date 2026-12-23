import { act, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { MensajeChat } from './MensajeChat.tsx'

const TEXTO = 'Debes $ 334.946 <b>hoy</b>.\n\nVence el 31 de diciembre de 2026.'

it('resalta las cifras sin cambiar el texto ni interpretar HTML', () => {
  const { container } = render(<MensajeChat autor="Agente" texto={TEXTO} />)
  expect(container.querySelectorAll('p')[1].textContent).toBe(TEXTO)
  expect(screen.getAllByRole('strong').map((e) => e.textContent)).toEqual([
    '$ 334.946',
    '31 de diciembre de 2026',
  ])
  expect(container.querySelector('b')).toBeNull()
})

it('no resalta lo que escribe la persona', () => {
  render(<MensajeChat propio autor="Mariana" texto={TEXTO} />)
  expect(screen.queryByRole('strong')).toBeNull()
})

/** Escritura que la prueba mueve a mano. */
function manual() {
  let visibles = 0
  let avisar = () => {}
  return {
    obtenerVisibles: () => visibles,
    suscribir: (oyente: () => void) => {
      avisar = oyente
      return vi.fn()
    },
    mover: (n: number) => {
      visibles = n
      act(avisar)
    },
  }
}

it('mientras se escribe, un lector de pantalla tiene el texto entero una sola vez', () => {
  const escritura = manual()
  const { container, rerender } = render(
    <MensajeChat autor="Agente" texto={TEXTO} escritura={escritura} />,
  )
  /** Lo que queda al quitar todo lo que no se lee. */
  const leido = () => {
    const copia = container.querySelectorAll('p')[1].cloneNode(true) as HTMLElement
    for (const e of copia.querySelectorAll('[aria-hidden="true"]')) e.remove()
    return copia.textContent
  }
  for (const n of [0, 5, 15, TEXTO.length]) {
    escritura.mover(n)
    expect(leido()).toBe(TEXTO)
    expect(container.querySelector('[class*="falta"]')?.textContent).toBe(TEXTO.slice(n))
  }
  expect(container.querySelector('[role="status"], [aria-live]')).toBeNull()
  rerender(<MensajeChat autor="Agente" texto={TEXTO} />)
  expect(container.querySelectorAll('p')[1].textContent).toBe(TEXTO)
})
