import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { Contexto } from '../../api/grabacion.ts'
import { formatearDia, TEXTOS } from '../../contenido/textos.ts'
import { contexto } from '../../pruebas/contexto.ts'
import { CreditosPersona } from './CreditosPersona.tsx'

const textos = TEXTOS.ficha
const pintar = (ficha: Contexto = contexto, consultados: number[] = [], onAbrir?: () => void) =>
  render(
    <CreditosPersona
      nombre="Ana Ruiz"
      ficha={ficha}
      consultados={new Set(consultados)}
      nivel={4}
      onAlternar={onAbrir}
    />,
  )
const seccion = () => screen.getByRole('region', { name: /^Sus? .*créditos?$/ })
const bloque = (nombre: RegExp) =>
  screen.getByRole('heading', { name: nombre, hidden: true }).parentElement!
const fila = (dentro: HTMLElement, nombre: string) =>
  within(dentro).getByText(nombre).parentElement!.textContent
const credito = (numero: number) =>
  screen.getByText(new RegExp(`, número ${numero}$`), { selector: 'li *' }).closest('li')!

it('resume a quien está en mora', () => {
  pintar()
  expect(screen.getByRole('heading', { name: 'Sus 2 créditos' })).toBeInTheDocument()
  expect(seccion()).toHaveTextContent('Saldo total $ 700.000')
  expect(seccion()).toHaveTextContent('Ana Ruiz 31 días de mora, $ 200.000 vencidos')
})

it('dice "Al día" si no hay mora', () => {
  pintar({ ...contexto, dias_mora: 0 })
  expect(seccion()).toHaveTextContent('Ana Ruiz Al día')
  expect(seccion()).not.toHaveTextContent('31 días de mora,')
})

it('cada crédito dice su saldo y sus cuotas, sin las que están en cero', () => {
  pintar()
  expect(credito(7)).toHaveTextContent('Saldo $ 700.000')
  expect(credito(7)).toHaveTextContent('12 cuotas: 5 pagadas, 2 vencidas y 5 por vencer')
  expect(credito(8)).toHaveTextContent(/1 cuota: 1 pagada$/)
})

it('detalla cada crédito y los pagos, con las fechas en palabras', () => {
  pintar()
  const mora = bloque(/consumo, número 7 \(en mora\)/)
  expect(fila(mora, 'Valor vencido')).toContain('$ 200.000')
  expect(fila(mora, 'Vencido desde')).toContain('1 de diciembre de 2025')
  expect(fila(mora, 'Días de mora')).toContain('31')
  expect(fila(mora, 'Próxima cuota')).toContain('Número 8, $ 100.000, vence el 31 de enero de 2026')
  expect(fila(mora, 'Monto')).toContain('$ 1.000.000')
  expect(fila(mora, 'Tasa')).toContain('20,00 % EA')
  const pagado = bloque(/número 8 \(pagado\)/)
  expect(within(pagado).queryByText('Vencido desde')).toBeNull()
  expect(fila(pagado, 'Próxima cuota')).toContain('No quedan cuotas por vencer')
  expect(fila(pagado, 'Plazo')).toContain('1 mes')
  expect(bloque(/^Últimos pagos$/)).toHaveTextContent(
    '1 de octubre de 2025: $ 100.000 por PSE, crédito número 7',
  )
  expect(screen.getByText(/persona ficticia/)).toHaveTextContent('1 de enero de 2026')
})

it('sin pagos lo dice', () => {
  pintar({ ...contexto, ultimos_pagos: [] })
  expect(screen.getByText(textos.sinPagos)).toBeInTheDocument()
})

it('una fecha sin hora no se corre de día', () => {
  expect(formatearDia('2027-01-01')).toBe('1 de enero de 2027')
  expect(formatearDia('2026-12-31')).toBe('31 de diciembre de 2026')
})

it('los datos completos empiezan plegados y avisa al abrirlos', async () => {
  const abrir = vi.fn()
  pintar(contexto, [], abrir)
  expect(document.querySelector('details')!.open).toBe(false)
  await userEvent.click(screen.getByText(textos.abrir))
  expect(document.querySelector('details')!.open).toBe(true)
  await vi.waitFor(() => expect(abrir).toHaveBeenCalledOnce())
})

describe('consultados', () => {
  it('con varios marca solo los consultados', () => {
    pintar(contexto, [7])
    expect(screen.getAllByText(textos.consultado)).toHaveLength(1)
    expect(credito(7)).toHaveTextContent('Consultado para esta respuesta')
  })

  it('con uno solo no marca nada', () => {
    pintar({ ...contexto, creditos: [contexto.creditos[0]] }, [7])
    expect(screen.getByRole('heading', { name: 'Su crédito' })).toBeInTheDocument()
    expect(screen.queryByText(textos.consultado)).toBeNull()
  })
})
