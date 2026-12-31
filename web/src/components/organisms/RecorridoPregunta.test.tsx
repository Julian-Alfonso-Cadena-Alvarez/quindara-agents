import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { EventoAgente } from '../../api/eventos.ts'
import type { Paso } from '../../api/fuente.ts'
import { historialDe } from '../../api/historial.ts'
import { agruparPorTurno } from '../../api/turnos.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { vigilarPagina } from '../../pruebas/desplazar.ts'
import { activo, consulta, herramienta, respuesta, ruta, sinCupo } from '../../pruebas/eventos.ts'
import { RecorridoPregunta } from './RecorridoPregunta.tsx'

const textos = TEXTOS.recorrido
const quieto = { animar: false, pausado: false, velocidad: 1, desde: 0 }

/** La última pregunta de la conversación; cada elemento de `previas` son los eventos de otra. */
function elemento(
  eventos: readonly EventoAgente[],
  movimiento = quieto,
  conOrquestador = false,
  previas: readonly EventoAgente[][] = [],
  abierto = true,
) {
  const pasos = [...previas, eventos].flatMap((suyos, turno): Paso[] => [
    {
      tipo: 'mensaje_usuario',
      turno,
      texto: turno === previas.length ? '¿Cuánto debo?' : `Anterior ${turno + 1}`,
    },
    ...suyos.map((evento): Paso => ({ tipo: 'evento', turno, evento })),
  ])
  const turnos = agruparPorTurno(pasos, conOrquestador)
  const turno = turnos[previas.length]
  return (
    <RecorridoPregunta
      turno={turno}
      historial={historialDe(turnos, turno.numero)}
      usuario="Mariana"
      abierto={abierto}
      movimiento={movimiento}
    />
  )
}

const claves = () => screen.getAllByRole('button').map((b) => b.dataset.paso)
const caja = (clave: string) => document.querySelector<HTMLElement>(`[data-paso="${clave}"]`)!
const detalle = () => document.querySelector<HTMLElement>('[class*="_detalle_"][id]')!
/** Lo único que un lector de pantalla lee solo. */
const anuncio = () => screen.getByRole('status')
async function abrir(clave: string) {
  await userEvent.click(caja(clave))
  return detalle()
}

const fija = (datos: { bloqueo?: 'entrada' | 'salida'; fallo?: true }): EventoAgente => ({
  evento: 'respuesta',
  datos: { texto: 'Texto fijo', ...datos },
})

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
    expect(claves()).toEqual([
      'pregunta',
      'filtro',
      'contexto',
      'agente',
      'accion-0',
      'accion-1',
      'consultar_pagos',
      'generar_certificado_pdf',
      'salida',
      'respuesta',
      'contexto-siguiente',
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
    expect(estado(/^Filtro de entrada/)).toContain(textos.estados.en_curso)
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
      expect(document.querySelector('[data-a="salida"]')).toHaveAttribute('data-de', 'orquestador')
    })

    it('si el turno solo trae la respuesta, no inventa pasos', () => {
      for (const final of [respuesta, sinCupo]) {
        const { unmount } = render(elemento([final], quieto, true))
        expect(claves()).toEqual([
          'pregunta',
          'filtro',
          'contexto',
          'salida',
          'respuesta',
          'contexto-siguiente',
        ])
        expect(caja('contexto')).toHaveTextContent(textos.estados.sin_dato)
        expect(screen.getByText(textos.sinDato)).toBeInTheDocument()
        unmount()
      }
    })

    it('si el filtro detuvo la pregunta, lo dice y no aparece ningún agente', () => {
      render(elemento([fija({ bloqueo: 'entrada' })], undefined, true))
      expect(claves()).toEqual(['pregunta', 'filtro', 'respuesta', 'contexto-siguiente'])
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
      expect(detalle()).toHaveTextContent(/requisitos, tasas/)
    })
  })

  it('abre el detalle al enfocar o tocar un paso y lo cierra con Escape', async () => {
    render(elemento([activo(), herramienta('consultar_creditos', '2 créditos'), respuesta]))
    for (let i = 0; i < 5; i++) await userEvent.tab()
    const abierta = screen.getByRole('button', { name: /Consultar créditos/ })
    expect(abierta).toHaveFocus()
    expect(abierta).toHaveAttribute('aria-expanded', 'true')
    expect(abierta).toHaveAttribute('aria-controls', detalle().id)
    for (const dato of ['consultar_creditos', 'credito_id: 1', '2 créditos', 'Estado de cuenta']) {
      expect(within(detalle()).getByText(dato)).toBeInTheDocument()
    }
    await userEvent.keyboard('{Escape}')
    expect(abierta).toHaveAttribute('aria-expanded', 'false')
    expect(detalle()).toBeEmptyDOMElement()

    await userEvent.click(screen.getByRole('button', { name: /^Filtro de entrada/ }))
    expect(within(detalle()).getByText(textos.detalleFiltro)).toBeInTheDocument()
  })

  it('el detalle se trae a la vista al tocar un paso, no al recorrerlos con el teclado', async () => {
    const deLaPagina = vigilarPagina()
    render(<div style={{ overflowY: 'auto' }}>{elemento([activo(), respuesta])}</div>)
    const panel = detalle().closest<HTMLElement>('[style*="overflow"]')!
    // El panel mide 400 px; el detalle queda debajo y el paso, arriba.
    const medida = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    medida.mockImplementation(function (this: HTMLElement) {
      if (this === panel) return new DOMRect(0, 0, 0, 400)
      return new DOMRect(0, (this === detalle() ? 450 : 10) - panel.scrollTop, 0, 50)
    })
    await userEvent.tab()
    expect(detalle()).toHaveTextContent('¿Cuánto debo?')
    // Si se trajera, el paso enfocado podría quedar fuera de la pantalla.
    expect(panel.scrollTop).toBe(0)
    await userEvent.keyboard('{Enter}')
    expect(panel.scrollTop).toBe(100)
    await userEvent.keyboard('{Escape}')
    expect(panel.scrollTop).toBe(10)
    expect(deLaPagina).not.toHaveBeenCalled()
    medida.mockRestore()
  })

  it('no pierde el foco si la herramienta enfocada se acaba de usar', () => {
    const { rerender } = render(elemento([activo()]))
    screen.getByRole('button', { name: /Próximo pago/ }).focus()
    rerender(elemento([activo(), herramienta('proximo_pago')]))
    const usada = screen.getByRole('button', { name: /1 Próximo pago/ })
    expect(usada).toHaveFocus()
    expect(usada).toHaveAttribute('aria-expanded', 'true')
  })

  it('el detalle se anuncia al abrirlo, no cuando la reproducción lo cambia', async () => {
    const { rerender } = render(elemento([activo()]))
    const region = anuncio()
    expect(region).toBeEmptyDOMElement()
    await abrir('contexto-siguiente')
    expect(region).toHaveTextContent(textos.contextoPendiente)

    const cambios = vi.fn()
    const vigia = new MutationObserver(cambios)
    vigia.observe(region, { childList: true, characterData: true, attributes: true, subtree: true })
    rerender(elemento([activo(), respuesta]))
    expect(detalle()).toHaveTextContent(textos.suma)
    await Promise.resolve()
    expect(cambios).not.toHaveBeenCalled()
    expect(detalle().closest('[aria-live], [role="status"]')).toBeNull()

    await abrir('salida')
    expect(anuncio()).toBe(region)
    expect(region).toHaveTextContent(`${textos.salida}. ${textos.detalleRespuesta}`)
    expect(cambios).toHaveBeenCalled()
    vigia.disconnect()
    await userEvent.keyboard('{Escape}')
    expect(region).toBeEmptyDOMElement()
  })

  it('los pulsos no los nota un lector de pantalla', () => {
    render(elemento([activo(), herramienta('proximo_pago')], { ...quieto, animar: true }))
    const pulsos = document.querySelectorAll('[data-de]')
    // Pregunta, filtro, contexto, agente y herramienta: uno por cada línea que recorre.
    expect(pulsos).toHaveLength(4)
    for (const pulso of pulsos) expect(pulso.closest('[aria-hidden="true"]')).not.toBeNull()
  })

  describe('detalle de cada fase', () => {
    const MOTIVO = 'Pregunta por un acuerdo.'
    const completo = () =>
      elemento(
        [
          {
            evento: 'enrutamiento',
            datos: {
              opciones: ['estado_cuenta', 'atencion_cliente', 'cobranza'],
              elegido: 'cobranza',
              motivo: MOTIVO,
            },
          },
          activo('cobranza'),
          {
            evento: 'herramienta',
            datos: {
              agente: 'cobranza',
              nombre: 'consultar_mora',
              argumentos_sin_pii: { credito_id: 3 },
              resultado_resumido: '45 días de mora',
            },
          },
          {
            evento: 'consulta_agente',
            datos: {
              de: 'cobranza',
              a: 'estado_cuenta',
              pregunta: '¿Cuánto tiene vencido?',
              respuesta_resumida: '$ 1.222.094',
              salto: 1,
            },
          },
          respuesta,
        ],
        quieto,
        true,
        [
          [ruta('estado_cuenta'), activo(), respuesta],
          [ruta('atencion_cliente'), activo('atencion_cliente'), respuesta],
        ],
      )

    /** Una fila por cada una de la tabla "Detalle de cada fase" del spec. */
    const ESPERADO: Readonly<Record<string, RegExp>> = {
      pregunta: /¿Cuánto debo\?/,
      filtro: /reglas revisa cada pregunta antes de enviarla al modelo.*mensaje fijo/,
      contexto:
        /Pregunta 1, Estado de cuenta.*Anterior 1.*Pregunta 2, Atención al cliente.*Anterior 2.*hasta 6/,
      orquestador: /Pregunta por un acuerdo\..*elige un agente de la lista, o ninguno/,
      'opcion-estado_cuenta': /estado_cuenta.*saldo, cuotas, pagos.*no lo eligió/,
      'opcion-atencion_cliente': /atencion_cliente.*requisitos, tasas.*no lo eligió/,
      agente: /cobranza.*acuerdo de pago.*Puede usar sus herramientas/,
      'accion-0': /consultar_mora.*Cobranza.*credito_id: 3.*45 días de mora/,
      'accion-1': /Consulta a Estado de cuenta.*Cobranza.*¿Cuánto tiene vencido\?.*\$ 1\.222\.094/,
      simular_acuerdo: /simular_acuerdo.*no la usó/,
      proponer_acuerdo: /proponer_acuerdo.*no la usó/,
      salida: /revisa lo que escribe el modelo antes de mostrarlo.*mensaje fijo/,
      respuesta: /revisa lo que escribe el modelo antes de mostrarlo.*mensaje fijo/,
      'contexto-siguiente': /Se suma.*¿Cuánto debo\?.*últimas 6/,
    }

    it('ninguna fase pierde su detalle', async () => {
      render(completo())
      const cajas = screen.getAllByRole('button')
      expect(cajas.map((c) => c.dataset.paso)).toEqual(Object.keys(ESPERADO))
      for (const abierta of cajas) {
        await userEvent.click(abierta)
        expect(detalle()).toHaveTextContent(ESPERADO[abierta.dataset.paso!])
        await userEvent.keyboard('{Escape}')
        expect(detalle()).toBeEmptyDOMElement()
        expect(abierta).toHaveFocus()
      }
    })

    it('el orquestador y cada agente llevan su avatar, y también uno desconocido', () => {
      const { unmount } = render(completo())
      const accesorio = (clave: string) =>
        caja(clave).querySelector('[data-accesorio]')?.getAttribute('data-accesorio')
      expect(accesorio('orquestador')).toBe('antenas')
      expect(accesorio('opcion-estado_cuenta')).toBe('gafas')
      expect(accesorio('agente')).toBe('corbatin')
      unmount()
      render(elemento([activo('agente_nuevo'), herramienta('algo_nuevo'), respuesta]))
      expect(caja('agente').querySelector('[data-cara="bot"]')).not.toBeNull()
      expect(accesorio('agente')).toBeUndefined()
    })
  })

  describe('contexto', () => {
    const atendida = [activo(), respuesta]
    const con = (eventos: EventoAgente[], cuantas: number) =>
      render(elemento(eventos, quieto, false, Array(cuantas).fill(atendida)))
    const casillas = (clave: string) =>
      [...caja(clave).querySelectorAll<HTMLElement>('[data-casilla]')].map((c) => c.dataset.casilla)

    it('dice cuántas preguntas lleva, cuáles y quién las respondió', () => {
      con(atendida, 2)
      expect(caja('contexto')).toHaveTextContent('2 de 6 preguntas')
      expect(caja('contexto')).toHaveTextContent('Estado de cuenta: Anterior 1')
      expect(casillas('contexto').filter((c) => c === 'llena')).toHaveLength(2)
      expect(caja('contexto-siguiente')).toHaveTextContent('3 de 6 preguntas')
      expect(casillas('contexto-siguiente').indexOf('nueva')).toBe(2)
      expect(caja('contexto-siguiente').className).toMatch(/_siguiente_/)
    })

    it('sin nada guardado lo dice', async () => {
      con(atendida, 0)
      expect(caja('contexto')).toHaveTextContent('0 de 6 preguntas')
      expect(caja('contexto')).toHaveTextContent(textos.contextoVacio)
      expect(await abrir('contexto')).toHaveTextContent(/hasta 6/)
    })

    it('con seis llenas dice cuál olvida', async () => {
      con(atendida, 6)
      expect(caja('contexto-siguiente')).toHaveTextContent('6 de 6 preguntas')
      expect(caja('contexto-siguiente')).toHaveTextContent(/sale la más antigua/)
      expect(await abrir('contexto-siguiente')).toHaveTextContent(/Sale la más antigua\s*Anterior 1/)
    })

    it('la que nadie atendió se recuerda sin decir que la respondió un agente', async () => {
      render(elemento(atendida, quieto, true, [[ruta(null), respuesta]]))
      expect(await abrir('contexto')).toHaveTextContent(/Pregunta 1, sin agente\s*Anterior 1/)
    })

    it.each<['entrada' | 'salida' | 'fallo' | 'sin_cupo', EventoAgente[], RegExp]>([
      ['entrada', [fija({ bloqueo: 'entrada' })], /filtro de entrada/],
      ['salida', [activo(), fija({ bloqueo: 'salida' })], /filtro de salida/],
      ['fallo', [activo(), fija({ fallo: true })], /falló/],
      ['sin_cupo', [activo(), sinCupo], /cupo/],
    ])('si no se guarda, dice por qué: %s', async (motivo, eventos, porQue) => {
      con(eventos, 2)
      const siguiente = caja('contexto-siguiente')
      expect(siguiente).toHaveTextContent('2 de 6 preguntas')
      expect(siguiente).toHaveTextContent(textos.sinGuardar[motivo])
      expect(casillas('contexto-siguiente')).not.toContain('nueva')
      expect(siguiente.className).not.toMatch(/_siguiente_/)
      expect(textos.sinGuardar[motivo]).toMatch(porQue)
      expect(await abrir('contexto-siguiente')).toHaveTextContent(porQue)
      expect(detalle()).not.toHaveTextContent('Se suma')
    })

    it('sin terminar, el siguiente queda pendiente y sin cuenta', () => {
      con([activo()], 2)
      expect(caja('contexto-siguiente')).toHaveTextContent(textos.estados.pendiente)
      expect(caja('contexto-siguiente')).not.toHaveTextContent(/de 6 preguntas/)
      expect(casillas('contexto-siguiente')).toEqual([])
    })
  })

  describe('un turno sin respuesta', () => {
    const sinRespuesta = (abierto: boolean, movimiento = quieto) =>
      elemento(
        [ruta('estado_cuenta'), activo(), herramienta('consultar_creditos')],
        movimiento,
        true,
        [[activo(), respuesta]],
        abierto,
      )

    it.each([
      ['abierto', quieto],
      ['grabación en pausa', { ...quieto, pausado: true }],
    ])('%s: todavía puede terminar', async (_, movimiento) => {
      render(sinRespuesta(true, movimiento))
      const siguiente = caja('contexto-siguiente')
      expect(siguiente).toHaveTextContent(textos.contextoPendiente)
      expect(siguiente).toHaveTextContent(textos.estados.pendiente)
      expect(siguiente).not.toHaveTextContent(/de 6 preguntas/)
      expect(await abrir('contexto-siguiente')).toHaveTextContent(textos.contextoPendiente)
      expect(await abrir('salida')).toHaveTextContent(textos.detalleRespuesta)
    })

    it('en vivo y detenido: no terminó, no se suma y nada queda por venir', async () => {
      render(sinRespuesta(false))
      const siguiente = caja('contexto-siguiente')
      expect(siguiente).toHaveTextContent('1 de 6 preguntas')
      expect(siguiente).toHaveTextContent(textos.cortada)
      expect(siguiente.querySelectorAll('[data-casilla="llena"]')).toHaveLength(1)
      expect(siguiente.querySelector('[data-casilla="nueva"]')).toBeNull()
      expect(await abrir('contexto-siguiente')).toHaveTextContent(textos.detalleSiguienteCortada)
      for (const clave of ['salida', 'respuesta', 'proximo_pago']) {
        expect(caja(clave)).toHaveTextContent(textos.sinDato)
        expect(await abrir(clave)).toHaveTextContent(textos.detalleCortada)
      }
      const diagrama = screen.getAllByRole('button').map((b) => b.textContent).join(' ')
      expect(diagrama).not.toMatch(/todavía|Se sabe cuando/)
    })

    it('detenido antes de elegir agente, tampoco espera una elección', async () => {
      render(elemento([], quieto, true, [], false))
      expect(caja('orquestador')).toHaveTextContent(textos.estados.sin_dato)
      expect(await abrir('orquestador')).toHaveTextContent(textos.detalleCortada)
      expect(detalle()).not.toHaveTextContent(textos.detalleOrquestadorPendiente)
      expect(caja('contexto')).toHaveTextContent(textos.estados.sin_dato)
    })
  })

  // Los finales y las esperas menos comunes: su frase sigue en el detalle.
  it.each<[string, string, string, EventoAgente[], boolean]>([
    ['nadie atiende el tema', 'respuesta', 'ningún agente atiende el tema', [ruta(null), respuesta], true],
    ['no llegó a un agente', 'respuesta', 'terminó sin llegar a un agente', [respuesta], true],
    ['sin cupo', 'respuesta', 'terminó sin respuesta del agente', [activo(), sinCupo], false],
    ['filtro sin registro', 'filtro', 'terminó sin registro de este paso', [respuesta], true],
    ['detenida, en el filtro', 'filtro', 'no la recibió el orquestador', [fija({ bloqueo: 'entrada' })], true],
    ['detenida, en la respuesta', 'respuesta', 'no la recibió el orquestador', [fija({ bloqueo: 'entrada' })], true],
    ['herramienta sin usar aún', 'proximo_pago', 'no la ha usado en esta pregunta', [activo()], false],
    ['orquestador sin elegir', 'orquestador', 'Todavía no ha elegido', [], true],
  ])('conserva el detalle: %s', async (_, clave, frase, eventos, conOrquestador) => {
    render(elemento(eventos, quieto, conOrquestador))
    expect(await abrir(clave)).toHaveTextContent(frase)
  })

  it('la caja de la respuesta no repite lo que dice el filtro de salida; su detalle sí', async () => {
    render(elemento([activo(), respuesta]))
    expect(caja('salida')).toHaveTextContent(textos.salidaNota)
    expect(caja('respuesta').textContent?.trim()).toMatch(/^Respuesta\s+hecho$/)
    expect(await abrir('respuesta')).toHaveTextContent(textos.detalleRespuesta)
  })

  describe('filtro de salida', () => {
    it.each<[string, EventoAgente[]]>([
      ['fallo', [ruta('estado_cuenta'), activo(), fija({ fallo: true })]],
      ['sin cupo', [ruta('estado_cuenta'), activo(), sinCupo]],
      ['nadie atiende', [ruta(null), respuesta]],
    ])('sin texto que revisar no se da por hecho: %s', async (_, eventos) => {
      render(elemento(eventos))
      expect(caja('salida')).toHaveTextContent(textos.salidaOmitida)
      expect(caja('salida')).not.toHaveTextContent(textos.estados.hecho)
      expect(await abrir('salida')).toHaveTextContent(textos.detalleSalidaOmitida)
    })

    it('si falló, la respuesta tampoco dice que un filtro la revisó', async () => {
      render(elemento([ruta('estado_cuenta'), activo(), fija({ fallo: true })]))
      expect(caja('respuesta')).toHaveTextContent(textos.falloNota)
      expect(await abrir('respuesta')).toHaveTextContent(textos.detalleFallo)
    })

    it('si detuvo el texto, lo dicen él y la respuesta', async () => {
      render(elemento([ruta('estado_cuenta'), activo(), fija({ bloqueo: 'salida' })]))
      expect(caja('salida')).toHaveTextContent(textos.salidaDetuvoNota)
      expect(caja('respuesta')).toHaveTextContent(textos.salidaDetuvo)
      for (const clave of ['salida', 'respuesta']) {
        expect(await abrir(clave)).toHaveTextContent(textos.detalleSalidaDetuvo)
      }
    })
  })

  it('la animación termina en el contexto siguiente', () => {
    render(
      elemento([ruta('estado_cuenta'), activo(), respuesta], { ...quieto, animar: true }, true),
    )
    const pulsos = [...document.querySelectorAll<HTMLElement>('[data-de]')]
    expect(pulsos.map(({ dataset }) => [dataset.de, dataset.a])).toEqual([
      ['pregunta', 'filtro'],
      ['filtro', 'contexto'],
      ['contexto', 'orquestador'],
      ['orquestador', 'agente'],
      ['agente', 'salida'],
      ['salida', 'respuesta'],
      ['respuesta', 'contexto-siguiente'],
    ])
  })
})
