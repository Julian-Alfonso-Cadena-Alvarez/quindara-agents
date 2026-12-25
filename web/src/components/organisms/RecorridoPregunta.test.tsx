import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { EventoAgente } from '../../api/eventos.ts'
import { agruparPorTurno } from '../../api/turnos.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { activo, consulta, herramienta, respuesta, ruta, sinCupo } from '../../pruebas/eventos.ts'
import { RecorridoPregunta } from './RecorridoPregunta.tsx'

const textos = TEXTOS.recorrido
const quieto = { animar: false, pausado: false, velocidad: 1, desde: 0 }

function elemento(eventos: readonly EventoAgente[], movimiento = quieto, conOrquestador = false) {
  const pasos = [
    { tipo: 'mensaje_usuario' as const, turno: 0, texto: '¿Cuánto debo?' },
    ...eventos.map((evento) => ({ tipo: 'evento' as const, turno: 0, evento })),
  ]
  const [turno] = agruparPorTurno(pasos, conOrquestador)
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
    expect(screen.getAllByText(textos.sinDato)).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /^Agente/ })).toBeNull()
  })

  describe('con orquestador', () => {
    const MOTIVO = 'Pregunta por su saldo.'

    it('muestra a quiénes podía elegir, el elegido, el motivo y sus herramientas', () => {
      render(
        elemento([
          ruta('atencion_cliente', MOTIVO),
          activo('atencion_cliente'),
          herramienta('buscar_politicas', '4 secciones'),
          respuesta,
        ]),
      )
      expect(screen.getByRole('button', { name: /^Orquestador/ })).toHaveTextContent(
        `Orquestador ${textos.motivo}: ${MOTIVO} hecho`,
      )
      expect(nombres(textos.opciones)).toEqual([
        'Estado de cuenta no elegido',
        'Atención al cliente elegido hecho',
      ])
      expect(nombres(textos.usadas)).toEqual(['1 Lineamientos 4 secciones hecho'])
      expect(nombres(textos.libres)).toEqual(['Radicar PQRS sin usar'])
    })

    it('sin elegido no hay herramientas y la respuesta sugiere un asesor', () => {
      render(elemento([ruta(null, MOTIVO), respuesta], { ...quieto, animar: true }))
      expect(nombres(textos.opciones)).toEqual([
        'Estado de cuenta no elegido',
        'Atención al cliente no elegido',
      ])
      expect(screen.getByText(textos.ninguno)).toBeInTheDocument()
      expect(screen.getByText(textos.asesorNota)).toBeInTheDocument()
      expect(screen.queryByRole('list', { name: textos.libres })).toBeNull()
      expect(document.querySelector('[data-a="respuesta"]')).toHaveAttribute(
        'data-de',
        'orquestador',
      )
    })

    it('si el turno solo trae la respuesta, no inventa pasos', () => {
      for (const final of [respuesta, sinCupo]) {
        const { unmount } = render(elemento([final], quieto, true))
        expect(screen.getAllByRole('button').map((b) => b.dataset.paso)).toEqual([
          'pregunta',
          'filtro',
          'respuesta',
        ])
        expect(screen.getByText(textos.sinDato)).toBeInTheDocument()
        unmount()
      }
    })

    it('si el filtro detuvo la pregunta, lo dice y no aparece ningún agente', () => {
      const bloqueada: EventoAgente = {
        evento: 'respuesta',
        datos: { texto: 'Texto fijo', bloqueo: 'entrada' },
      }
      render(elemento([bloqueada], undefined, true))
      expect(screen.getAllByRole('button').map((b) => b.dataset.paso)).toEqual([
        'pregunta',
        'filtro',
        'respuesta',
      ])
      expect(screen.getByText(textos.filtroDetuvo)).toBeInTheDocument()
      expect(screen.getByText(textos.detenidaNota)).toBeInTheDocument()
    })

    it('antes de elegir no adelanta la decisión, y sin cupo después de elegir se dice', () => {
      const { rerender } = render(elemento([], quieto, true))
      expect(screen.getByRole('button', { name: /^Orquestador/ })).toHaveTextContent(
        textos.estados.pendiente,
      )
      expect(screen.queryByRole('list', { name: textos.opciones })).toBeNull()
      rerender(elemento([ruta('estado_cuenta', MOTIVO), activo(), sinCupo], quieto, true))
      expect(screen.getByRole('button', { name: /^Sin respuesta/ })).toBeInTheDocument()
      expect(nombres(textos.opciones)[0]).toBe('Estado de cuenta elegido hecho')
    })

    it('el detalle de un agente no elegido dice qué atiende', async () => {
      render(elemento([ruta('estado_cuenta', MOTIVO), activo(), respuesta]))
      await userEvent.click(screen.getByRole('button', { name: /^Atención al cliente/ }))
      expect(screen.getByText(textos.detalleNoElegido)).toBeInTheDocument()
      expect(screen.getByText(/requisitos, tasas/)).toBeInTheDocument()
    })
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
