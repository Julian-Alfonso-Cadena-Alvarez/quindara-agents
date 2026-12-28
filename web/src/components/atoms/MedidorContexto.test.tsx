import { render } from '@testing-library/react'
import { expect, it } from 'vitest'

import { MedidorContexto } from './MedidorContexto.tsx'

it.each([
  [0, false, '......'],
  [2, false, 'xx....'],
  [3, true, 'xxN...'],
  [6, false, 'xxxxxx'],
  // Fuera de rango no cambia el número de casillas.
  [0, true, '......'],
  [-1, true, '......'],
  [9, true, 'xxxxxN'],
])('con %i llenas y nueva=%s dibuja %s', (llenas, nueva, esperado) => {
  const { container } = render(<MedidorContexto llenas={llenas} nueva={nueva} />)
  const signos: Record<string, string> = { llena: 'x', nueva: 'N', vacia: '.' }
  const casillas = [...container.querySelectorAll<HTMLElement>('[data-casilla]')]
  expect(casillas.map((c) => signos[c.dataset.casilla!]).join('')).toBe(esperado)
  expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
})
