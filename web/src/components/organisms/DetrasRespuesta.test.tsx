import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import mora120 from '../../../public/recordings/estado-cuenta-mora-120.json'
import type { EstadoDecidido } from '../../api/acuerdo.ts'
import type { EventoAgente } from '../../api/eventos.ts'
import type { Contexto } from '../../api/grabacion.ts'
import { historialDe } from '../../api/historial.ts'
import { validarGrabacion } from '../../api/validacion.ts'
import { agruparPorTurno } from '../../api/turnos.ts'
import { formatearDia, TEXTOS } from '../../contenido/textos.ts'
import { contexto } from '../../pruebas/contexto.ts'
import { activo, herramienta, respuesta, ruta } from '../../pruebas/eventos.ts'
import { DetrasRespuesta } from './DetrasRespuesta.tsx'

const textos = TEXTOS.detras
const PREGUNTA = '¿Cuánto debo?'

interface Opciones {
  ficha?: Contexto | null
  decision?: EstadoDecidido
  desde?: number
  abierto?: boolean
}

function elemento(
  eventos: readonly EventoAgente[],
  { ficha = contexto, decision, desde = Infinity, abierto = false }: Opciones = {},
) {
  const turnos = agruparPorTurno([
    { tipo: 'mensaje_usuario', turno: 0, texto: PREGUNTA },
    ...eventos.map((evento) => ({ tipo: 'evento', turno: 0, evento }) as const),
  ])
  return (
    <DetrasRespuesta
      turno={turnos[0]}
      historial={historialDe(turnos, 1)}
      usuario="Ana"
      nombre="Ana Ruiz"
      ficha={ficha}
      decisiones={decision && [{ acuerdoId: 21, estado: decision }]}
      abierto={abierto}
      movimiento={{ animar: true, pausado: false, velocidad: 1, desde }}
    />
  )
}
const pintar = (eventos: readonly EventoAgente[], opciones?: Opciones) =>
  render(elemento(eventos, opciones))

const base = () => screen.getByRole('region', { name: textos.base })
const leido = () => base().textContent!.replace(/\s+/g, ' ').trim()
const diagrama = () => screen.getByRole('button', { name: textos.diagrama })
const recorrido = () => screen.queryByRole('region', { name: TEXTOS.recorrido.titulo(1) })

it('dice quién respondió y a qué pregunta', () => {
  pintar([ruta('atencion_cliente'), activo('atencion_cliente'), respuesta])
  const panel = screen.getByRole('region', { name: textos.titulo })
  expect(within(panel).getByText(PREGUNTA)).toBeInTheDocument()
  expect(panel.querySelector('[data-accesorio]')).toHaveAttribute('data-accesorio', 'diadema')
})

describe('lo que dice la base', () => {
  const alDia: Contexto = {
    ...contexto,
    creditos: [{ ...contexto.creditos[0], valor_vencido: '$ 0', vencida_desde: null, dias_mora: 0 }],
  }
  const sinProxima: Contexto = {
    ...contexto,
    creditos: [{ ...contexto.creditos[0], proxima_cuota: null }],
  }
  const pagos = ['2025-10-01', '2025-09-01', '2025-08-01', '2025-07-01'].map((fecha) => ({
    ...contexto.ultimos_pagos[0],
    fecha,
  }))
  const citada: EventoAgente = {
    evento: 'respuesta',
    datos: {
      texto: 'Listo',
      fuentes: [
        { documento: 'mora', titulo: 'Mora y acuerdos', seccion: 'Acuerdos de pago', ancla: 'a' },
      ],
    },
  }

  /** Una por cada fila de la tabla del spec. */
  it.each<[string, EventoAgente[], Contexto, string]>([
    [
      'Consultar créditos',
      [herramienta('consultar_creditos', 'ok', [7, 8]), respuesta],
      contexto,
      'Saldo Crédito de consumo, número 7 $ 700.000 Crédito de libre inversión, número 8 $ 0',
    ],
    [
      'Próximo pago, vencido',
      [herramienta('proximo_pago', 'ok', [7]), respuesta],
      contexto,
      'Próximo pago Crédito de consumo, número 7 Valor vencido $ 200.000 Vencido desde 1 de diciembre de 2025 Días de mora 31 Próxima cuota Número 8, $ 100.000, vence el 31 de enero de 2026',
    ],
    [
      'Próximo pago, vencido y sin más cuotas',
      [herramienta('proximo_pago', 'ok', [7]), respuesta],
      sinProxima,
      'Días de mora 31',
    ],
    [
      'Próximo pago, al día',
      [herramienta('proximo_pago', 'ok', [7]), respuesta],
      alDia,
      'Próximo pago Crédito de consumo, número 7 Próxima cuota Número 8, $ 100.000, vence el 31 de enero de 2026',
    ],
    [
      'Próximo pago, ya pagado',
      [herramienta('proximo_pago', 'ok', [8]), respuesta],
      contexto,
      'Próxima cuota No quedan cuotas por vencer',
    ],
    [
      'Historial de pagos',
      [herramienta('consultar_pagos', 'ok', [7]), respuesta],
      { ...contexto, ultimos_pagos: pagos },
      'Últimos pagos 1 de octubre de 2025, por PSE, crédito número 7 $ 100.000 1 de septiembre de 2025, por PSE, crédito número 7 $ 100.000 1 de agosto de 2025, por PSE, crédito número 7 $ 100.000',
    ],
    [
      'Certificado PDF',
      [herramienta('generar_certificado_pdf', 'ok', [7]), respuesta],
      contexto,
      'Certificado Crédito de consumo, número 7',
    ],
    [
      'Lineamientos',
      [herramienta('buscar_politicas', '4 secciones'), citada],
      contexto,
      'Lineamientos Mora y acuerdos, «Acuerdos de pago»',
    ],
    [
      'Radicar PQRS',
      [herramienta('crear_pqrs', 'PQRS radicada con el número 52'), respuesta],
      contexto,
      'Radicar PQRS PQRS radicada con el número 52',
    ],
    [
      'Consultar mora',
      [herramienta('consultar_mora', 'ok', [7]), respuesta],
      contexto,
      'Mora Crédito de consumo, número 7 Días de mora 31 Valor vencido $ 200.000',
    ],
    [
      'Simular acuerdo',
      [herramienta('simular_acuerdo', '10 opciones simuladas', [7]), respuesta],
      contexto,
      'Simular acuerdo 10 opciones simuladas',
    ],
  ])('%s', (_, eventos, ficha, esperado) => {
    pintar(eventos, { ficha })
    expect(leido()).toMatch(new RegExp(`${esperado.replace(/[$().«»]/g, '\\$&')}$`))
  })

  const pedido = [
    activo('cobranza'),
    herramienta('proponer_acuerdo', 'Acuerdo 21 pendiente de aprobación'),
    { evento: 'pendiente_aprobacion', datos: { tipo: 'acuerdo', id: 21 } },
    respuesta,
  ] satisfies EventoAgente[]

  it('la decisión del asesor sale con el acuerdo', () => {
    const { rerender } = pintar(pedido)
    expect(leido()).toMatch(/Pedir acuerdo Acuerdo 21 pendiente de aprobación$/)
    rerender(elemento(pedido, { decision: 'aprobado' }))
    expect(leido()).toMatch(/pendiente de aprobación Un asesor lo aprobó\.$/)
    rerender(elemento(pedido, { decision: 'rechazado' }))
    expect(leido()).toMatch(/pendiente de aprobación Un asesor lo rechazó\.$/)
  })

  it('una consulta dice quién le preguntó a quién', () => {
    const consulta: EventoAgente = {
      evento: 'consulta_agente',
      datos: {
        de: 'cobranza',
        a: 'estado_cuenta',
        pregunta: '¿Cuánto tiene vencido?',
        respuesta_resumida: 'Tiene $ 200.000',
        salto: 1,
      },
    }
    pintar([activo('cobranza'), consulta, respuesta])
    expect(leido()).toMatch(
      /Cobranza le preguntó a Estado de cuenta Pregunta ¿Cuánto tiene vencido\? Respuesta Tiene \$ 200\.000$/,
    )
  })

  it('en la grabación de Jorge sale la próxima cuota que dice la respuesta', () => {
    const { turnos, contexto: ficha } = validarGrabacion(mora120)
    const { eventos } = turnos[4]
    const { valor, vence, numero } = ficha!.creditos[0].proxima_cuota!
    const dicho = eventos.find((e) => e.evento === 'respuesta')!.datos.texto
    expect(dicho).toContain(valor)
    expect(dicho).toContain(formatearDia(vence))
    pintar(eventos, { ficha })
    expect(base()).toHaveTextContent(TEXTOS.ficha.cuota(numero, valor, formatearDia(vence)))
  })

  it('sin herramientas lo dice', () => {
    pintar([activo(), respuesta])
    expect(base()).toHaveTextContent(textos.sinHerramientas)
  })

  it('mientras el agente trabaja no dice que no usó herramientas', () => {
    const { rerender } = pintar([activo()], { abierto: true })
    expect(base()).toHaveTextContent(textos.basePendiente)
    expect(base().className).toMatch(/reserva/)
    rerender(elemento([activo(), respuesta]))
    expect(base()).toHaveTextContent(textos.sinHerramientas)
    expect(base().className).not.toMatch(/reserva/)
  })

  it('una herramienta desconocida o sin resultado se lee igual', () => {
    pintar([activo(), herramienta('ver_seguro', ''), respuesta])
    expect(leido()).toMatch(/Ver seguro Sin resultado$/)
  })

  it('sin ficha usa los resúmenes y no muestra créditos', () => {
    const consultar = herramienta('consultar_creditos', '1 crédito, 1 en mora', [7])
    pintar([activo(), consultar, respuesta], { ficha: null })
    expect(leido()).toMatch(/Consultar créditos 1 crédito, 1 en mora$/)
    expect(screen.queryByRole('heading', { name: /^Sus? / })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

it('marca los créditos que leyó la herramienta, y sin ese dato ninguno', () => {
  const { rerender } = pintar([activo(), herramienta('consultar_creditos', 'ok', [7]), respuesta])
  expect(screen.getAllByText(TEXTOS.ficha.consultado)).toHaveLength(1)
  rerender(elemento([activo(), herramienta('consultar_creditos'), respuesta]))
  expect(screen.queryByText(TEXTOS.ficha.consultado)).toBeNull()
})

describe('diagrama', () => {
  it('empieza abierto y se puede cerrar', async () => {
    pintar([activo(), respuesta])
    expect(diagrama()).toHaveAttribute('aria-expanded', 'true')
    expect(document.getElementById(diagrama().getAttribute('aria-controls')!)).toContainElement(
      recorrido(),
    )
    await userEvent.click(diagrama())
    expect(diagrama()).toHaveAttribute('aria-expanded', 'false')
    expect(diagrama()).not.toHaveAttribute('aria-controls')
    // Mientras se pliega sigue a la vista, pero ya no se puede alcanzar.
    expect(recorrido()!.closest('[inert]')).not.toBeNull()
    await waitFor(() => expect(recorrido()).toBeNull())
  })

  it('recuerda cómo lo dejaron y lo avisa', async () => {
    const onDiagrama = vi.fn()
    const turnos = agruparPorTurno([{ tipo: 'mensaje_usuario', turno: 0, texto: PREGUNTA }])
    render(
      <DetrasRespuesta
        turno={turnos[0]}
        historial={historialDe(turnos, 1)}
        usuario="Ana"
        nombre="Ana Ruiz"
        ficha={null}
        abierto={false}
        movimiento={{ animar: false, pausado: false, velocidad: 1, desde: 0 }}
        diagramaInicial={{ abierto: false, desde: 0 }}
        onDiagrama={onDiagrama}
      />,
    )
    expect(diagrama()).toHaveAttribute('aria-expanded', 'false')
    expect(recorrido()).toBeNull()
    await userEvent.click(diagrama())
    expect(onDiagrama).toHaveBeenLastCalledWith(expect.objectContaining({ abierto: true }))
  })

  it('cerrarlo y abrirlo no repite la animación', async () => {
    const pulsos = () => document.querySelectorAll('[data-de]').length
    const { rerender } = pintar([activo()], { desde: 0, abierto: true })
    expect(pulsos()).toBeGreaterThan(0)
    await userEvent.click(diagrama())
    await userEvent.click(diagrama())
    expect(pulsos()).toBe(0)
    // Lo que llega después sí se mueve.
    rerender(elemento([activo(), herramienta('proximo_pago')], { desde: 2, abierto: true }))
    expect(pulsos()).toBe(1)
  })

  it('el detalle de una fase se anuncia una sola vez', async () => {
    pintar([activo(), respuesta])
    await userEvent.click(screen.getByRole('button', { name: /^Filtro de entrada/ }))
    const frase = TEXTOS.recorrido.detalleFiltro
    const vivas = document.querySelectorAll('[role="status"], [aria-live]')
    expect([...vivas].filter((e) => e.textContent!.includes(frase))).toHaveLength(1)
    // El texto visible queda fuera de la región que se anuncia.
    expect(screen.getByText(frase).closest('[role="status"], [aria-live]')).toBeNull()
  })
})
