import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { EventoAgente } from '../../api/eventos.ts'
import { agruparPorTurno } from '../../api/turnos.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { activo, consulta, herramienta, respuesta, sinCupo } from '../../pruebas/eventos.ts'
import { RecorridoPregunta } from './RecorridoPregunta.tsx'

const textos = TEXTOS.recorrido
const quieto = { animar: false, pausado: false, velocidad: 1, desde: 0 }

function elemento(eventos: readonly EventoAgente[], movimiento = quieto) {
  const [turno] = agruparPorTurno([
    { tipo: 'mensaje_usuario', turno: 0, texto: '¿Cuánto debo?' },
    ...eventos.map((evento) => ({ tipo: 'evento' as const, turno: 0, evento })),
  ])
  return <RecorridoPregunta turno={turno} usuario="Mariana" abierto movimiento={movimiento} />
}

const nombres = (lista: string) =>
  within(screen.getByRole('list', { name: lista }))
    .getAllByRole('button')
    .map((b) => b.textContent?.replace(/\s+/g, ' ').trim())

describe('RecorridoPregunta', () => {
  it('se lee en orden, con nombres legibles', () => {
    render(
      elemento([
        activo(),
        herramienta('proximo_pago', '2 cuotas'),
        herramienta('consultar_creditos', ''),
        respuesta,
      ]),
    )
    expect(screen.getAllByRole('button').map((b) => b.dataset.paso)).toEqual([
      'pregunta',
      'filtro',
      'agente',
      'accion-0',
      'accion-1',
      'consultar_pagos',
      'generar_certificado_pdf',
      'respuesta',
    ])
    expect(nombres(textos.usadas)).toEqual([
      '1 Próximo pago 2 cuotas hecho',
      '2 Consultar créditos Sin resultado hecho',
    ])
    expect(nombres(textos.libres)).toEqual([
      'Historial de pagos sin usar',
      'Certificado PDF sin usar',
    ])
  })

  it('un paso que no ha ocurrido no se anuncia como hecho', () => {
    render(elemento([activo()]))
    const estado = (nombre: RegExp) => screen.getByRole('button', { name: nombre }).textContent
    expect(estado(/^Filtro/)).toContain(textos.estados.en_curso)
    expect(estado(/^Respuesta/)).toContain(textos.estados.pendiente)
    expect(nombres(textos.libres)).toHaveLength(4)
  })

  it('soporta ninguna herramienta, seis llamadas repetidas y consultas a otros agentes', () => {
    const { rerender } = render(elemento([activo(), respuesta]))
    expect(screen.queryByRole('list', { name: textos.usadas })).toBeNull()
    expect(nombres(textos.libres)).toHaveLength(4)

    rerender(elemento([activo(), ...Array(6).fill(herramienta('consultar_pagos')), respuesta]))
    expect(nombres(textos.usadas)).toHaveLength(6)

    rerender(elemento([activo(), consulta, herramienta('algo_nuevo'), respuesta]))
    expect(nombres(textos.usadas)).toEqual([
      '1 Consulta a Cobranza Sí hecho',
      '2 Algo nuevo ok hecho',
    ])

    rerender(elemento([activo('agente_nuevo'), respuesta]))
    expect(screen.queryByRole('list', { name: textos.libres })).toBeNull()
    expect(screen.getByRole('button', { name: /Agente agente nuevo/ })).toBeInTheDocument()

    rerender(elemento([sinCupo]))
    expect(screen.getByRole('button', { name: /^Sin respuesta/ })).toBeInTheDocument()
    expect(screen.getAllByText(textos.sinDato)).toHaveLength(2)
  })

  it('abre el detalle al enfocar o tocar un paso y lo cierra con Escape', async () => {
    render(elemento([activo(), herramienta('consultar_creditos', '2 créditos'), respuesta]))
    for (let i = 0; i < 4; i++) await userEvent.tab()
    const caja = screen.getByRole('button', { name: /Consultar créditos/ })
    expect(caja).toHaveFocus()
    expect(caja).toHaveAttribute('aria-expanded', 'true')
    const detalle = document.getElementById(caja.getAttribute('aria-controls')!)!
    for (const dato of ['consultar_creditos', 'credito_id: 1', '2 créditos', 'Estado de cuenta']) {
      expect(within(detalle).getByText(dato)).toBeInTheDocument()
    }
    await userEvent.keyboard('{Escape}')
    expect(caja).toHaveAttribute('aria-expanded', 'false')
    expect(detalle).toBeEmptyDOMElement()

    await userEvent.click(screen.getByRole('button', { name: /^Filtro/ }))
    expect(within(detalle).getByText(textos.detalleFiltro)).toBeInTheDocument()
  })

  it('no pierde el foco si la herramienta enfocada se acaba de usar', () => {
    const { rerender } = render(elemento([activo()]))
    screen.getByRole('button', { name: /Próximo pago/ }).focus()
    rerender(elemento([activo(), herramienta('proximo_pago')]))
    const caja = screen.getByRole('button', { name: /1 Próximo pago/ })
    expect(caja).toHaveFocus()
    expect(caja).toHaveAttribute('aria-expanded', 'true')
  })

  it('los pulsos no los nota un lector de pantalla', () => {
    render(elemento([activo(), herramienta('proximo_pago')], { ...quieto, animar: true }))
    const pulsos = document.querySelectorAll('[data-de]')
    expect(pulsos).toHaveLength(2)
    for (const pulso of pulsos) expect(pulso.closest('[aria-hidden="true"]')).not.toBeNull()
  })
})
