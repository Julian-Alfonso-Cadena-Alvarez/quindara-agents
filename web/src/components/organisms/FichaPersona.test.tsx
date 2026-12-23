import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'

import { formatearDia } from '../../contenido/textos.ts'
import { contexto } from '../../pruebas/contexto.ts'
import { FichaPersona } from './FichaPersona.tsx'

const resumen = () => document.querySelector('summary')!
const bloque = (nombre: RegExp) =>
  screen.getByRole('heading', { name: nombre, hidden: true }).parentElement!
const fila = (dentro: HTMLElement, nombre: string) =>
  within(dentro).getByText(nombre).parentElement!.textContent

it('resume a quien está en mora', () => {
  render(<FichaPersona nombre="Ana Ruiz" contexto={contexto} />)
  expect(resumen()).toHaveTextContent(
    'Ana Ruiz 2 créditos Saldo total $ 700.000 31 días de mora, $ 200.000 vencidos',
  )
})

it('dice "Al día" si no hay mora', () => {
  render(<FichaPersona nombre="Ana Ruiz" contexto={{ ...contexto, dias_mora: 0 }} />)
  expect(resumen()).toHaveTextContent('Al día')
  expect(resumen()).not.toHaveTextContent('mora')
})

it('detalla cada crédito y los pagos, con las fechas en palabras', () => {
  render(<FichaPersona nombre="Ana Ruiz" contexto={contexto} />)
  const mora = bloque(/consumo, número 7 \(en mora\)/)
  expect(fila(mora, 'Cuotas')).toContain('5 pagadas, 2 vencidas y 5 por vencer')
  expect(fila(mora, 'Vencido desde')).toContain('1 de diciembre de 2025')
  expect(fila(mora, 'Próxima cuota')).toContain('Número 8, $ 100.000, vence el 31 de enero de 2026')
  expect(fila(mora, 'Tasa')).toContain('20,00 % EA')
  const pagado = bloque(/número 8 \(pagado\)/)
  expect(within(pagado).queryByText('Vencido desde')).toBeNull()
  expect(fila(pagado, 'Próxima cuota')).toContain('No quedan cuotas por vencer')
  expect(fila(pagado, 'Plazo')).toContain('1 mes')
  expect(bloque(/Últimos pagos/)).toHaveTextContent(
    '1 de octubre de 2025: $ 100.000 por PSE, crédito número 7',
  )
  expect(screen.getByText(/persona ficticia/)).toHaveTextContent('1 de enero de 2026')
})

it('una fecha sin hora no se corre de día', () => {
  expect(formatearDia('2027-01-01')).toBe('1 de enero de 2027')
  expect(formatearDia('2026-12-31')).toBe('31 de diciembre de 2026')
})
