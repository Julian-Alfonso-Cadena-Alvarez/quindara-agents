import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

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
