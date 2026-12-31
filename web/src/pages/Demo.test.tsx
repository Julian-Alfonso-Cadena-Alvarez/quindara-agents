import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import fixture from '../api/__fixtures__/prueba-dos-turnos.json'
import conOrquestador from '../api/__fixtures__/prueba-orquestador.json'
import { SALIDA_MS } from '../api/ritmo.ts'
import { AUTOR } from '../contenido/autor.ts'
import { PERSONAJES } from '../contenido/personajes.ts'
import { formatearFecha, TEXTOS } from '../contenido/textos.ts'
import { contexto } from '../pruebas/contexto.ts'
import {
  desplazar,
  elHilo,
  HILO_AL_FINAL,
  medirHilo,
  vigilarPagina,
} from '../pruebas/desplazar.ts'
import { flujoAbierto, sse } from '../pruebas/flujo.ts'

const API = 'http://localhost:8000'
const [mariana, andres, jorge] = PERSONAJES

/** Rutas simuladas: la prueba cambia las que necesita. */
let rutas: Record<string, (init?: RequestInit) => Response | Promise<Response>>
const falso = vi.fn<typeof fetch>(async (url, init) => {
  const ruta = rutas[String(url)]
  return ruta ? ruta(init) : new Response('', { status: 404 })
})

const grabacion = { ...fixture, personaje: mariana.nombre }
const resumen = {
  id: fixture.id,
  titulo: fixture.titulo,
  personaje: mariana.nombre,
  fecha_grabacion: fixture.fecha_grabacion,
}

/** Ancho de la ventana; `girar` lo cambia con la página abierta. */
let esAncha = false
const alGirar = new Set<() => void>()
function girar(ancha: boolean) {
  esAncha = ancha
  act(() => alGirar.forEach((avisar) => avisar()))
}

/** `Demo` decide el modo en vivo al importarse, como en la compilación. Con `sitio`, dentro de `App`. */
async function abrir({ apiUrl = '', menosMovimiento = false, ancha = false, sitio = false } = {}) {
  vi.stubEnv('VITE_API_URL', apiUrl)
  esAncha = ancha
  alGirar.clear()
  vi.stubGlobal('matchMedia', (consulta: string) => ({
    matches: consulta.includes('motion') ? menosMovimiento : esAncha,
    addEventListener: (_: string, avisar: () => void) => alGirar.add(avisar),
    removeEventListener: (_: string, avisar: () => void) => alGirar.delete(avisar),
  }))
  vi.resetModules()
  if (sitio) {
    const { App } = await import('./App.tsx')
    return render(<App />)
  }
  const { Demo } = await import('./Demo.tsx')
  const { useRuta } = await import('../api/rutas.ts')
  // Como `App`: la demo recibe los parámetros y quien sigue a la dirección es quien la monta.
  const Montada = () => <Demo parametros={useRuta().parametros} />
  return render(<Montada />)
}

const boton = (name: string | RegExp) => screen.getByRole('button', { name })
const progreso = (vistos: number) => TEXTOS.controles.progreso(vistos, 8)
const recorrido = (pregunta: number) =>
  within(screen.getByRole('region', { name: TEXTOS.recorrido.titulo(pregunta) }))
/** El botón que abre el detrás de una respuesta. */
const verDetras = (pregunta: number) => boton(`${TEXTOS.detras.ver} ${pregunta}`)
const buscarDetras = () => screen.queryByRole('region', { name: TEXTOS.detras.titulo })
/** En angosto, la hoja que lo contiene. */
const buscarHoja = () => screen.queryByRole('dialog', { name: TEXTOS.detras.panel })
/** La pregunta cuyo detrás está a la vista: la del encabezado, no las que lista el contexto. */
const detrasDe = () => buscarDetras()?.querySelector('h3 + p')?.textContent
/** Con reloj falso: avanza hasta que la grabación llegue a ese paso. */
async function pasa(paso: number) {
  while (screen.queryByText(progreso(paso)) === null) {
    await act(() => vi.advanceTimersByTimeAsync(50))
  }
}
/** Quién firma cada respuesta, en orden; sin quien sale debajo mientras se funde. */
const autores = () =>
  [...document.querySelectorAll('[class*="autor"]')]
    .filter((e) => !e.closest('[aria-hidden]'))
    .map((e) => e.textContent)
    .filter((autor) => autor !== mariana.nombreCorto)
/** Lo que ya se ve de la respuesta que se escribe. */
const textoVisible = () => {
  const palabras = document.querySelectorAll('[data-escribiendo] [class*="palabra"]')
  if (palabras.length === 0) return undefined
  return [...palabras].flatMap((e) => (e.matches('[class*="falta"]') ? [] : e.textContent)).join('')
}
/** Los tres puntos de la espera. */
const puntos = () => document.querySelectorAll('[class*="puntos"]')
/** Los mensajes que entran creciendo. */
const creciendo = () => document.querySelectorAll('[class*="_crece"]')
/** Lo que tarda en terminar un fundido o el crecimiento de un globo. */
const fundido = () => act(() => vi.advanceTimersByTimeAsync(SALIDA_MS.agente))
/** Lo que tarda en irse la conversación anterior: al desmontarse cancela lo que tenía pendiente. */
const salida = () => act(() => new Promise<void>((listo) => setTimeout(listo, SALIDA_MS.pantalla)))
/** Con reloj falso: el detrás de otra pregunta entra cuando el anterior termina de salir. */
const relevo = () => act(() => vi.advanceTimersByTimeAsync(SALIDA_MS.pantalla))
/** Las pruebas no cargan los estilos: lo que se mueve se reconoce por sus clases y sus pulsos. */
const enMovimiento = () =>
  document.querySelectorAll('[data-de], [class*="dibujar"], [class*="encender"]').length

beforeEach(() => {
  window.history.replaceState(null, '', '/demo')
  rutas = {
    '/recordings/index.json': () => Response.json([resumen]),
    [`/recordings/${fixture.id}.json`]: () => Response.json(grabacion),
  }
  falso.mockClear()
  vi.stubGlobal('fetch', falso)
})

describe('Demo grabada', () => {
  it('explica que todavía no hay grabaciones', async () => {
    rutas['/recordings/index.json'] = () => Response.json([])
    await abrir()
    expect(await screen.findByText(TEXTOS.grabacion.vaciaTitulo)).toBeInTheDocument()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.queryByText(/Mariana/)).toBeNull()
    expect(screen.queryByRole('group', { name: TEXTOS.controles.titulo })).toBeNull()
  })

  it('empieza sola y se puede llevar al final', async () => {
    await abrir({ ancha: true })
    expect(await screen.findByText('Pregunta uno')).toBeInTheDocument()
    expect(boton('Pausar')).toBeInTheDocument()
    await userEvent.click(boton('Ir al final'))
    await userEvent.click(verDetras(1))
    await salida()

    const usadas = recorrido(1).getByRole('list', { name: TEXTOS.recorrido.usadas })
    expect(within(usadas).getAllByRole('button').map((b) => b.textContent?.trim())).toEqual([
      '1 Herramienta x 3 filas hecho',
      '2 Consulta a agente b Resumen hecho',
    ])
    await userEvent.click(within(usadas).getByRole('button', { name: /Herramienta x/ }))
    expect(recorrido(1).getByText('herramienta_x')).toBeInTheDocument()
    expect(recorrido(1).getByText('limite: 3')).toBeInTheDocument()
    expect(screen.getByText('Respuesta uno')).toBeInTheDocument()
    expect(screen.getByText('Pregunta dos')).toBeInTheDocument()
    // Al comienzo del hilo, con la hora; en el encabezado, siempre a la vista, solo el día.
    expect(screen.getByText(formatearFecha(fixture.fecha_grabacion))).toBeInTheDocument()
    expect(screen.getByText(TEXTOS.grabacion.etiqueta('1 de enero de 2026'))).toBeInTheDocument()
    expect(screen.getByText('modelo-falso')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', progreso(8))
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '8')
    expect(screen.getByText(TEXTOS.anuncios.terminado)).toHaveAttribute('role', 'status')
  })

  it('pausa, sigue, cambia de velocidad y reinicia', async () => {
    vi.useFakeTimers()
    await abrir()
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(screen.getByText(progreso(1))).toBeInTheDocument()

    act(() => boton('Pausar').click())
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(screen.getByText(progreso(1))).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: TEXTOS.recorrido.usadas })).toBeNull()

    const velocidad = screen.getByLabelText<HTMLSelectElement>('Velocidad')
    vi.useRealTimers()
    await userEvent.selectOptions(velocidad, '4×')
    expect(velocidad).toHaveValue('4')

    await userEvent.click(boton('Reproducir'))
    expect(await screen.findByText(progreso(3))).toBeInTheDocument()
    await userEvent.click(boton('Reiniciar'))
    expect(screen.getByText(progreso(1))).toBeInTheDocument()
  })

  it('muestra la decisión del asesor cuando termina la respuesta de ese turno', async () => {
    const abriendo = (e: Element | null) => e?.closest('[class*="_abre"]') ?? null
    const pendiente = () => screen.queryByText(TEXTOS.conversacion.pendiente('acuerdo', 21))
    const [uno, dos] = grabacion.turnos
    const pedido = { t_ms: 1, evento: 'pendiente_aprobacion', datos: { tipo: 'acuerdo', id: 21 } }
    const respuesta = { t_ms: 2, evento: 'respuesta', datos: { texto: 'Quedó pendiente.' } }
    const turnos = [
      {
        mensaje_usuario: uno.mensaje_usuario,
        eventos: [pedido, respuesta],
        decision: { acuerdo_id: 21, estado: 'aprobado' },
      },
      dos,
    ]
    rutas[`/recordings/${fixture.id}.json`] = () => Response.json({ ...grabacion, turnos })
    vi.useFakeTimers()
    await abrir()
    const decision = () => screen.queryByText(TEXTOS.asesor.enElChat.aprobado(21))
    const escrito = () => document.querySelector('[data-escribiendo]')?.textContent ?? ''
    const avanzar = () => act(() => vi.advanceTimersByTimeAsync(20))
    while (!escrito().includes(respuesta.datos.texto)) await avanzar()
    while (escrito()) {
      expect(decision()).toBeNull()
      await avanzar()
    }
    expect(decision()).toBeInTheDocument()
    expect(screen.queryByText(dos.mensaje_usuario)).toBeNull()
    // Los dos avisos llegaron durante la conversación.
    expect(abriendo(pendiente())).not.toBeNull()
    expect(abriendo(decision())).not.toBeNull()

    act(() => boton('Ir al final').click())
    expect(screen.getAllByText(TEXTOS.asesor.enElChat.aprobado(21))).toHaveLength(1)
    expect(abriendo(pendiente())).toBeNull()
    expect(abriendo(decision())).toBeNull()
  })

  it('la decisión sobre la última pregunta se trae a la vista, si nadie subió a leer', async () => {
    const [uno, dos] = grabacion.turnos
    const decision = { acuerdo_id: 21, estado: 'aprobado' }
    const pedido = { t_ms: 1, evento: 'pendiente_aprobacion', datos: { tipo: 'acuerdo', id: 21 } }
    // Se escribe en más de lo que el hilo acompaña a un mensaje que llega.
    const texto = 'Quedó pendiente. '.repeat(30)
    const eventos = [pedido, { t_ms: 2, evento: 'respuesta', datos: { texto } }]
    rutas[`/recordings/${fixture.id}.json`] = () =>
      Response.json({ ...grabacion, turnos: [uno, { ...dos, eventos, decision }] })
    medirHilo()
    vi.useFakeTimers()
    await abrir()
    const nota = () => screen.queryByText(TEXTOS.asesor.enElChat.aprobado(21))
    await pasa(8)
    while (nota() === null) {
      // Lo que se acercó a la respuesta: la nota queda más abajo.
      elHilo().scrollTop = HILO_AL_FINAL - 40
      await act(() => vi.advanceTimersByTimeAsync(10))
    }
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(elHilo().scrollTop).toBe(HILO_AL_FINAL)
  })

  it('con movimiento reducido se muestra completa', async () => {
    await abrir({ menosMovimiento: true })
    expect(await screen.findByText(progreso(8))).toBeInTheDocument()
  })

  it('muestra quién pregunta, sin selector, si solo hay un personaje grabado', async () => {
    await abrir()
    expect(await screen.findByText('Mariana · al día')).toBeInTheDocument()
    expect(screen.getByText(`(${mariana.nombre})`)).toBeInTheDocument()
    expect(screen.queryByRole('radio')).toBeNull()
  })

  it('ofrece solo los personajes con grabación y cambia entre ellos', async () => {
    const otra = { ...resumen, id: 'otra', personaje: jorge.clave }
    rutas['/recordings/index.json'] = () => Response.json([resumen, otra])
    rutas['/recordings/otra.json'] = () =>
      Response.json({
        ...grabacion,
        ...otra,
        turnos: [{ ...grabacion.turnos[0], mensaje_usuario: 'Soy Jorge' }],
      })
    await abrir()
    await screen.findByText('Pregunta uno')
    expect(screen.getAllByRole('radio')).toHaveLength(2)
    expect(
      screen.getByRole('radio', { name: `Mariana · al día (${mariana.nombre})` }),
    ).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: /Jorge Iván · 120 días de mora/ }))
    expect(await screen.findByText('Soy Jorge')).toBeInTheDocument()
    expect(screen.queryByText('Pregunta uno')).toBeNull()
  })

  describe('dirección', () => {
    beforeEach(() => {
      const otra = { ...resumen, id: 'otra', personaje: andres.nombre }
      rutas['/recordings/index.json'] = () => Response.json([resumen, otra])
      rutas['/recordings/otra.json'] = () => Response.json({ ...grabacion, ...otra })
    })
    const elegida = () => screen.findByRole('radio', { checked: true })

    it('abre a la persona pedida y al elegir otra cambia sin agregar historial', async () => {
      window.history.replaceState(null, '', '/demo?persona=2')
      const pasos = window.history.length
      await abrir()
      expect(await elegida()).toHaveAccessibleName(new RegExp(andres.nombre))
      await userEvent.click(screen.getByRole('radio', { name: new RegExp(mariana.nombre) }))
      expect(window.location.search).toBe('?persona=1')
      expect(window.history.length).toBe(pasos)
      expect(await elegida()).toHaveAccessibleName(new RegExp(mariana.nombre))
    })

    it.each(['?persona=9', '?persona=abc', '?persona=-2', '?persona=', '?persona=3'])(
      'con %s muestra a la persona por defecto, desde el comienzo',
      async (busqueda) => {
        window.history.replaceState(null, '', `/demo${busqueda}&pregunta=2`)
        await abrir()
        expect(await elegida()).toHaveAccessibleName(new RegExp(mariana.nombre))
        expect(await screen.findByText(/^Paso [12] de 8$/)).toBeInTheDocument()
      },
    )

    it('empieza en la pregunta pedida, con las anteriores completas; reiniciar va al comienzo', async () => {
      window.history.replaceState(null, '', '/demo?persona=2&pregunta=2')
      await abrir({ ancha: true })
      expect(await screen.findByText(progreso(6))).toBeInTheDocument()
      expect(screen.getByText('Respuesta uno')).toBeInTheDocument()
      expect(enMovimiento()).toBe(0)
      act(() => boton('Reiniciar').click())
      // Recién aparecida, la página puede tardar un instante en suscribirse al reproductor.
      expect(await screen.findByText(progreso(1))).toBeInTheDocument()
    })

    it('al cambiar de persona, el selector responde ya y la conversación anterior sale primero', async () => {
      const [uno] = grabacion.turnos
      rutas['/recordings/otra.json'] = () =>
        Response.json({
          ...grabacion,
          id: 'otra',
          personaje: andres.nombre,
          turnos: [{ ...uno, mensaje_usuario: 'Soy Andrés' }],
        })
      vi.useFakeTimers()
      await abrir()
      await act(() => vi.advanceTimersByTimeAsync(0))
      const anterior = screen.getByText(progreso(1))
      const elegir = screen.getByRole('radio', { name: new RegExp(andres.nombre) })

      act(() => elegir.click())
      expect(elegir).toBeChecked()
      expect(anterior.closest('[inert]')).not.toBeNull()
      await act(() => vi.advanceTimersByTimeAsync(129))
      expect(anterior).toBeInTheDocument()
      expect(screen.queryByText('Soy Andrés')).toBeNull()

      await act(() => vi.advanceTimersByTimeAsync(1))
      expect(anterior).not.toBeInTheDocument()
      expect(document.querySelector('[inert]')).toBeNull()
      act(() => boton('Ir al final').click())
      expect(screen.getByText('Soy Andrés')).toBeInTheDocument()
      expect(screen.queryByText('Pregunta uno')).toBeNull()
    })

    it('una pregunta que no existe empieza por la primera', async () => {
      window.history.replaceState(null, '', '/demo?persona=2&pregunta=40')
      await abrir()
      expect(await screen.findByText(progreso(1))).toBeInTheDocument()
    })
  })

  describe('créditos', () => {
    const conContexto = () => {
      rutas[`/recordings/${fixture.id}.json`] = () => Response.json({ ...grabacion, contexto })
    }

    it('sin contexto no aparecen', async () => {
      await abrir({ ancha: true, menosMovimiento: true })
      await screen.findByText(progreso(8))
      expect(buscarDetras()).toBeInTheDocument()
      expect(document.querySelector('details')).toBeNull()
    })

    it('en ancho se ven desde el comienzo', async () => {
      conContexto()
      vi.useFakeTimers()
      await abrir({ ancha: true })
      await act(() => vi.advanceTimersByTimeAsync(0))
      expect(screen.getByText(TEXTOS.detras.vacio)).toBeInTheDocument()
      expect(screen.getByText(mariana.nombre, { selector: 'aside *' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Sus 2 créditos', level: 3 })).toBeInTheDocument()
      await pasa(3)
      expect(screen.queryByText(TEXTOS.detras.vacio)).toBeNull()
      // Dentro del panel van un nivel por debajo de su título, que es h3.
      expect(screen.getAllByRole('heading', { name: 'Sus 2 créditos', level: 4 })).toHaveLength(1)
    })

    it('están plegados y al abrirlos pausa la conversación', async () => {
      conContexto()
      await abrir({ ancha: true })
      await screen.findByText('Pregunta uno')
      const datos = document.querySelector('details')!
      expect(datos.open).toBe(false)
      expect(boton('Pausar')).toBeInTheDocument()
      await userEvent.click(screen.getByText(TEXTOS.ficha.abrir))
      expect(datos.open).toBe(true)
      expect(await screen.findByRole('button', { name: 'Reproducir' })).toBeInTheDocument()
    })
  })

  it('no ofrece descargar el certificado', async () => {
    const herramienta = {
      t_ms: 0,
      evento: 'herramienta',
      datos: {
        agente: 'estado_cuenta',
        nombre: 'generar_certificado_pdf',
        argumentos_sin_pii: { credito_id: 1 },
        resultado_resumido: 'Certificado listo para descargar',
      },
    }
    rutas[`/recordings/${fixture.id}.json`] = () =>
      Response.json({ ...grabacion, turnos: [{ mensaje_usuario: 'x', eventos: [herramienta] }] })
    await abrir()
    const nota = await screen.findByText(TEXTOS.grabacion.certificado)
    expect(nota.closest('[class*="_abre"]')).not.toBeNull()
    expect(screen.queryByRole('button', { name: TEXTOS.enVivo.descargar })).toBeNull()
  })

  it('dice qué agente responde, cuándo cambia y de dónde salió', async () => {
    rutas[`/recordings/${fixture.id}.json`] = () =>
      Response.json({ ...conOrquestador, id: fixture.id })
    await abrir()
    await userEvent.click(await screen.findByRole('button', { name: 'Ir al final' }))
    expect(autores()).toEqual([
      'Estado de cuenta',
      'Atención al cliente',
      'Orquestador',
      'Mensaje automático',
      'Atención al cliente',
      'Estado de cuenta',
    ])
    const paso = (agente: string) => `El orquestador pasó la conversación a ${agente}`
    const cambios = screen.getAllByText(/^El orquestador pasó/)
    expect(cambios.map((e) => e.textContent)).toEqual([
      paso('Atención al cliente'),
      paso('Estado de cuenta'),
    ])
    const mensaje = cambios[0].closest('li')!.querySelector('[class*="autor"][class*="atencion"]')!
    expect(cambios[0].compareDocumentPosition(mensaje)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)

    const fuente = screen.getByRole('link', { name: /«Tiempo de respuesta»/ })
    expect(fuente).toHaveAttribute('href', '/lineamientos#requisitos/tiempo-de-respuesta')
    expect(fuente).toHaveAttribute('target', '_blank')
    expect(fuente).toHaveAccessibleName(/otra pestaña/)
  })

  describe('al pie de cada mensaje', () => {
    const activo = (agente: string) => ({ t_ms: 0, evento: 'agente_activo', datos: { agente } })
    const usar = (agente: string, nombre: string) => ({
      t_ms: 1,
      evento: 'herramienta',
      datos: { agente, nombre, argumentos_sin_pii: {}, resultado_resumido: 'ok' },
    })
    const responder = (texto: string) => ({ t_ms: 2, evento: 'respuesta', datos: { texto } })
    const sinCupo = { t_ms: 2, evento: 'sin_cupo', datos: { motivo: 'proveedor' } }

    /** El globo del bot en la única pregunta de la conversación. */
    async function globo(eventos: object[]) {
      rutas[`/recordings/${fixture.id}.json`] = () =>
        Response.json({ ...grabacion, turnos: [{ mensaje_usuario: 'x', eventos }] })
      await abrir({ menosMovimiento: true })
      await screen.findAllByText('x')
      return document.querySelectorAll('[class*="globo"]')[1]
    }

    it('dice la herramienta que usó y de quién es la de un agente consultado', async () => {
      const mensaje = await globo([
        activo('cobranza'),
        usar('cobranza', 'consultar_mora'),
        usar('estado_cuenta', 'consultar_creditos'),
        responder('Listo.'),
      ])
      expect(mensaje).toHaveTextContent(
        /^Listo\.Herramientas: Consultar mora y Consultar créditos \(Estado de cuenta\)$/,
      )
    })

    it('sin cupo también dice lo que alcanzó a usar', async () => {
      const mensaje = await globo([
        activo('cobranza'),
        usar('cobranza', 'consultar_mora'),
        sinCupo,
      ])
      expect(autores()).toEqual(['Mensaje automático'])
      expect(mensaje).toHaveTextContent(TEXTOS.sinCupo.motivos.proveedor)
      expect(mensaje).toHaveTextContent(/Herramienta: Consultar mora$/)
    })

    it('sin cupo y sin herramientas no lleva pie', async () => {
      const mensaje = await globo([sinCupo])
      expect(mensaje).toHaveTextContent(TEXTOS.sinCupo.motivos.proveedor)
      expect(mensaje).not.toHaveTextContent(/Herramienta/)
    })
  })

  it('una disculpa por un fallo es un mensaje automático, aunque hubiera un agente', async () => {
    const eventos = [
      { t_ms: 0, evento: 'agente_activo', datos: { agente: 'estado_cuenta' } },
      { t_ms: 1, evento: 'respuesta', datos: { texto: 'Algo falló.', fallo: true } },
    ]
    rutas[`/recordings/${fixture.id}.json`] = () =>
      Response.json({ ...grabacion, turnos: [{ mensaje_usuario: 'x', eventos }] })
    await abrir({ menosMovimiento: true })
    await screen.findByText('Algo falló.')
    expect(autores()).toEqual(['Mensaje automático'])
  })

  it('en una grabación sin orquestador no dice que él pasó la conversación', async () => {
    const de = (agente: string) => ({
      mensaje_usuario: 'x',
      eventos: [
        { t_ms: 0, evento: 'agente_activo', datos: { agente } },
        { t_ms: 1, evento: 'respuesta', datos: { texto: 'Listo.' } },
      ],
    })
    rutas[`/recordings/${fixture.id}.json`] = () =>
      Response.json({ ...grabacion, turnos: [de('estado_cuenta'), de('agente_nuevo')] })
    await abrir({ menosMovimiento: true })
    await screen.findAllByText('Listo.')
    expect(autores()).toEqual(['Estado de cuenta', 'agente nuevo'])
    expect(screen.queryByText(/^El orquestador pasó/)).toBeNull()
  })

  describe('escritura', () => {
    async function empezar(opciones = {}) {
      vi.useFakeTimers()
      await abrir({ ancha: true, ...opciones })
      await act(() => vi.advanceTimersByTimeAsync(0))
    }

    it('el recorrido no aparece hasta que la pregunta se envía', async () => {
      await empezar()
      await act(() => vi.advanceTimersByTimeAsync(200))
      // Entra completa, pero todavía no se ha enviado.
      expect(screen.getByText('Pregunta uno')).toBeInTheDocument()
      expect(puntos()).toHaveLength(0)
      expect(screen.queryByRole('region', { name: /Recorrido/ })).toBeNull()
      expect(screen.queryAllByText(TEXTOS.conversacion.trabajando)).toHaveLength(0)
      await pasa(2)
      await relevo()
      expect(recorrido(1).getByRole('button', { name: /^Pregunta de/ })).toBeInTheDocument()
      // En el hilo y en el encabezado del chat.
      expect(screen.getAllByText(TEXTOS.conversacion.trabajando)).toHaveLength(2)
      expect(document.querySelector('[data-escribiendo]')).toBeNull()
    })

    it('la respuesta enciende su paso al empezar a mostrarse', async () => {
      await empezar()
      await pasa(5)
      expect(recorrido(1).getByRole('button', { name: /^Respuesta/ })).toHaveTextContent(/ hecho$/)
      expect(textoVisible()).toBe('')
    })

    it('pausar la congela, ir al final la completa y reiniciar la limpia', async () => {
      const largo = 'uno dos tres cuatro cinco seis siete ocho nueve diez'
      const eventos = [{ t_ms: 1, evento: 'respuesta', datos: { texto: `Respuesta ${largo}` } }]
      const [uno, dos] = grabacion.turnos
      rutas[`/recordings/${fixture.id}.json`] = () =>
        Response.json({ ...grabacion, turnos: [{ ...uno, eventos }, dos] })
      await empezar()
      while (!textoVisible()) await act(() => vi.advanceTimersByTimeAsync(10))
      const visto = textoVisible()!
      expect(`Respuesta ${largo}`.startsWith(visto)).toBe(true)
      expect(visto.length).toBeLessThan(largo.length)
      act(() => boton('Pausar').click())
      await act(() => vi.advanceTimersByTimeAsync(60_000))
      expect(textoVisible()).toBe(visto)
      act(() => boton('Ir al final').click())
      expect(document.querySelector('[data-escribiendo]')).toBeNull()
      // De una vez: ninguna palabra queda apareciendo.
      const completa = screen.getByText(`Respuesta ${largo}`)
      expect(completa.closest('[class*="globo"]')!.querySelector('[class*="palabra"]')).toBeNull()
      await fundido()
      expect(vi.getTimerCount()).toBe(0)
      act(() => boton('Reiniciar').click())
      expect(screen.getByText('Pregunta uno')).toBeInTheDocument()
      expect(screen.queryByText(`Respuesta ${largo}`)).toBeNull()
    })

    it('mientras espera firma el orquestador, y el agente cuando lo elige', async () => {
      rutas[`/recordings/${fixture.id}.json`] = () =>
        Response.json({ ...conOrquestador, id: fixture.id })
      await empezar()
      const firma = () => puntos()[0]?.closest('[data-mensaje]')?.querySelectorAll('[class*="autor"]')
      const nombres = () => [...(firma() ?? [])].map((e) => e.textContent)
      while (puntos().length === 0) await act(() => vi.advanceTimersByTimeAsync(10))
      expect(nombres()).toEqual(['Orquestador'])
      while (nombres().length === 1) await act(() => vi.advanceTimersByTimeAsync(10))
      // Se funden: el que estaba queda debajo, solo a la vista.
      expect(nombres()).toEqual(['Orquestador', 'Estado de cuenta'])
      expect(firma()![0].closest('[aria-hidden="true"]')).not.toBeNull()
      expect(firma()![1].closest('[aria-hidden="true"]')).toBeNull()
    })

    it('al llegar la respuesta los puntos se van', async () => {
      await empezar()
      await pasa(4)
      expect(puntos()).toHaveLength(1)
      const quietos = () => puntos()[0].closest('[class*="pausado"]') !== null
      expect(quietos()).toBe(false)
      // Al pausar siguen, porque todavía falta la respuesta, pero se detienen.
      act(() => boton('Pausar').click())
      expect(puntos()).toHaveLength(1)
      expect(quietos()).toBe(true)
      act(() => boton('Reproducir').click())
      expect(quietos()).toBe(false)
      await pasa(5)
      expect(puntos()).toHaveLength(0)
      expect(creciendo().length).toBeGreaterThan(0)
      expect(screen.getAllByText('Respuesta uno')).toHaveLength(1)
    })

    it('si responde otro, su firma se funde con la de quien esperaba', async () => {
      const eventos = [
        { t_ms: 400, evento: 'respuesta', datos: { texto: 'No puedo.', bloqueo: 'entrada' } },
      ]
      rutas[`/recordings/${fixture.id}.json`] = () =>
        Response.json({ ...grabacion, turnos: [{ mensaje_usuario: 'x', eventos }] })
      await empezar()
      await act(() => vi.advanceTimersByTimeAsync(300))
      expect(autores()).toEqual(['Orquestador'])
      await act(() => vi.advanceTimersByTimeAsync(400))
      expect(autores()).toEqual(['Mensaje automático'])
      expect(screen.getByText('Orquestador').closest('[aria-hidden="true"]')).not.toBeNull()
      await fundido()
      expect(screen.queryByText('Orquestador')).toBeNull()
    })

    it('una respuesta que ya estaba no vuelve a crecer', async () => {
      const otra = { ...resumen, id: 'otra', personaje: andres.nombre }
      rutas['/recordings/index.json'] = () => Response.json([resumen, otra])
      rutas['/recordings/otra.json'] = () => Response.json({ ...grabacion, ...otra })
      window.history.replaceState(null, '', '/demo?persona=1&pregunta=2')
      await empezar()
      expect(screen.getByText('Respuesta uno')).toBeInTheDocument()
      expect(creciendo()).toHaveLength(0)

      // Pausar y seguir no monta otra vez los mensajes.
      const globo = screen.getByText('Respuesta uno').closest('[data-mensaje]')
      act(() => boton('Pausar').click())
      act(() => boton('Reproducir').click())
      expect(screen.getByText('Respuesta uno').closest('[data-mensaje]')).toBe(globo)
      expect(creciendo()).toHaveLength(0)

      // Otra persona, llevada al final a mitad de una respuesta que crecía.
      act(() => screen.getByRole('radio', { name: new RegExp(andres.nombre) }).click())
      await act(() => vi.advanceTimersByTimeAsync(SALIDA_MS.pantalla))
      await pasa(5)
      expect(creciendo().length).toBeGreaterThan(0)
      act(() => boton('Ir al final').click())
      expect(screen.getByText('Respuesta uno')).toBeInTheDocument()
      expect(creciendo()).toHaveLength(0)
    })

    it('el aviso de cambio de agente se abre solo cuando acaba de llegar', async () => {
      rutas[`/recordings/${fixture.id}.json`] = () =>
        Response.json({ ...conOrquestador, id: fixture.id })
      await empezar()
      const avisos = () => screen.queryAllByText(/^El orquestador pasó/)
      const abriendo = () => document.querySelectorAll('[class*="_abre"]')
      while (avisos().length === 0) await act(() => vi.advanceTimersByTimeAsync(50))
      expect(abriendo()).toHaveLength(1)
      expect(abriendo()[0]).toContainElement(avisos()[0])
      act(() => boton('Ir al final').click())
      expect(avisos()).toHaveLength(2)
      expect(abriendo()).toHaveLength(0)
    })

    it('con movimiento reducido no se escribe, tampoco al reproducirla otra vez', async () => {
      await empezar({ menosMovimiento: true })
      act(() => boton('Reproducir').click())
      expect(screen.getByText(progreso(1))).toBeInTheDocument()
      expect(screen.getAllByText('Pregunta uno').length).toBeGreaterThan(0)
      expect(document.querySelector('[data-escribiendo]')).toBeNull()
    })

    it('al desmontar no deja temporizadores', async () => {
      await empezar()
      await act(() => vi.advanceTimersByTimeAsync(300))
      cleanup()
      expect(vi.getTimerCount()).toBe(0)
    })
  })

  describe('la ventana del chat', () => {
    it('el encabezado dice quién atiende y qué está haciendo', async () => {
      rutas[`/recordings/${fixture.id}.json`] = () =>
        Response.json({ ...conOrquestador, id: fixture.id })
      const { espera, elige, atiende } = TEXTOS.conversacion.estado
      vi.useFakeTimers()
      await abrir()
      await act(() => vi.advanceTimersByTimeAsync(0))
      expect(screen.getByText(elige)).toBeInTheDocument()
      const encabezado = () => screen.getAllByRole('heading', { level: 2 })[0].closest('header')!
      /** Sin lo que sale debajo mientras se funde. */
      const estado = () =>
        [...encabezado().querySelectorAll('p')].find((p) => !p.closest('[aria-hidden]'))!.textContent
      const esperando = () => estado() === espera
      const avanzar = () => act(() => vi.advanceTimersByTimeAsync(50))
      while (!esperando()) await avanzar()
      expect(screen.getByText(elige).closest('[aria-hidden="true"]')).not.toBeNull()
      await act(() => vi.advanceTimersByTimeAsync(SALIDA_MS.agente))
      expect(screen.queryByText(elige)).toBeNull()
      // La pausa no la hace parecer terminada.
      act(() => boton('Pausar').click())
      expect(esperando()).toBe(true)
      act(() => boton('Reproducir').click())
      while (esperando()) await avanzar()
      expect(estado()).toBe(atiende('Estado de cuenta'))
      expect(screen.getByText(atiende('Estado de cuenta'))).toBeInTheDocument()
    })

    it('la fecha, el modelo y el archivo son lo primero del hilo', async () => {
      await abrir()
      const pregunta = await screen.findByText('Pregunta uno')
      const archivo = screen.getByRole('link', { name: TEXTOS.grabacion.archivo })
      expect(elHilo()).toContainElement(archivo)
      expect(archivo.compareDocumentPosition(pregunta)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    })

    it.each([
      ['en la pregunta pedida', '?persona=1&pregunta=2', 2],
      ['en la primera', '', 1],
    ])('con movimiento reducido abre %s', async (_, busqueda, numero) => {
      window.history.replaceState(null, '', `/demo${busqueda}`)
      medirHilo()
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        const [, pregunta] = /^pregunta-(\d)$/.exec(this.id) ?? []
        return new DOMRect(0, pregunta ? Number(pregunta) * 100 - elHilo().scrollTop : 0, 0, 0)
      })
      await abrir({ menosMovimiento: true })
      await screen.findByText(progreso(8))
      expect(elHilo().scrollTop).toBe(numero * 100)
    })

    it('ir al final baja el hilo aunque la persona hubiera subido', async () => {
      medirHilo()
      await abrir()
      await screen.findByText('Pregunta uno')
      desplazar(elHilo(), HILO_AL_FINAL)
      desplazar(elHilo(), 100)
      await userEvent.click(boton('Ir al final'))
      expect(elHilo().scrollTop).toBe(HILO_AL_FINAL)
    })
  })

  describe('el detrás de la respuesta', () => {
    async function empezar(ancha: boolean) {
      vi.useFakeTimers()
      await abrir({ ancha })
      await act(() => vi.advanceTimersByTimeAsync(0))
    }
    const clic = (elemento: Element) => act(() => (elemento as HTMLElement).click())
    const mensaje = (texto: string) => screen.getByText(texto).closest('[class*="globo"]')!

    describe('en pantallas anchas', () => {
      it('el detrás sigue la pregunta en curso', async () => {
        await empezar(true)
        expect(buscarDetras()).toBeNull()
        await pasa(2)
        await relevo()
        expect(recorrido(1).getByRole('button', { name: /^Pregunta de/ })).toBeInTheDocument()
        // Mientras se escribe la segunda pregunta sigue a la vista el detrás de la primera.
        await pasa(6)
        expect(detrasDe()).toBe('Pregunta uno')
        await pasa(7)
        await relevo()
        expect(detrasDe()).toBe('Pregunta dos')
        expect(screen.getAllByRole('region', { name: /Recorrido/ })).toHaveLength(1)
      })

      it('elegir una anterior pausa; al seguir vuelve a la actual', async () => {
        await empezar(true)
        await pasa(7)
        clic(verDetras(1))
        await relevo()
        expect(recorrido(1).getByRole('button', { name: /Herramienta x/ })).toBeInTheDocument()
        expect(enMovimiento()).toBe(0)
        await act(() => vi.advanceTimersByTimeAsync(60_000))
        expect(screen.getByText(progreso(7))).toBeInTheDocument()
        expect(detrasDe()).toBe('Pregunta uno')

        clic(boton('Reproducir'))
        await pasa(8)
        await relevo()
        expect(screen.getAllByRole('region', { name: /Recorrido/ })).toHaveLength(1)
        expect(detrasDe()).toBe('Pregunta dos')
      })

      it('el diagrama plegado sigue plegado al ver otra respuesta, y al reiniciar se abre', async () => {
        await empezar(true)
        await pasa(7)
        await relevo()
        const plegar = () => boton(TEXTOS.detras.diagrama)
        clic(plegar())
        clic(verDetras(1))
        await relevo()
        expect(detrasDe()).toBe('Pregunta uno')
        expect(plegar()).toHaveAttribute('aria-expanded', 'false')
        clic(boton('Reiniciar'))
        await pasa(2)
        await relevo()
        expect(plegar()).toHaveAttribute('aria-expanded', 'true')
      })

      /** Deja tiempo para mirar el panel de la segunda pregunta antes de que termine. */
      function alargarLaSegunda(otros = {}) {
        const [uno, dos] = grabacion.turnos
        const [pedido, fin] = dos.eventos
        const eventos = [pedido, { ...fin, t_ms: 5000 }]
        rutas[`/recordings/${fixture.id}.json`] = () =>
          Response.json({ ...grabacion, ...otros, turnos: [uno, { ...dos, eventos }] })
      }

      it('los datos abiertos siguen abiertos con otra pregunta, sin volver a pausar, y al reiniciar se cierran', async () => {
        alargarLaSegunda({ contexto })
        await empezar(true)
        await pasa(5)
        const datos = () => screen.getByRole('complementary').querySelector('details')!
        const avisado = () => act(() => vi.advanceTimersByTimeAsync(0))
        clic(screen.getByText(TEXTOS.ficha.abrir))
        await avisado()
        expect(datos().open).toBe(true)
        clic(boton('Reproducir'))
        const anterior = datos()
        await pasa(7)
        await relevo()
        expect(detrasDe()).toBe('Pregunta dos')
        expect(datos()).not.toBe(anterior)
        expect(datos().open).toBe(true)
        await avisado()
        expect(boton('Pausar')).toBeInTheDocument()
        clic(boton('Reiniciar'))
        await pasa(2)
        await relevo()
        expect(datos().open).toBe(false)
      })

      it.each([false, true])(
        'si el foco estaba en el panel que se va, pasa a la columna; menos movimiento: %s',
        async (menosMovimiento) => {
          vi.useFakeTimers()
          await abrir({ ancha: true, menosMovimiento })
          await act(() => vi.advanceTimersByTimeAsync(0))
          if (menosMovimiento) clic(boton('Reproducir'))
          await pasa(5)
          await relevo()
          const dentro = boton(TEXTOS.detras.diagrama)
          act(() => dentro.focus())
          await pasa(7)
          expect(screen.getByRole('complementary')).toHaveFocus()
          await relevo()
          expect(dentro).not.toBeInTheDocument()
          expect(screen.getByRole('complementary')).toHaveFocus()
        },
      )

      it('si el foco estaba en otra parte, el panel nuevo no lo toma', async () => {
        alargarLaSegunda()
        await empezar(true)
        await pasa(6)
        act(() => boton(TEXTOS.detras.diagrama).focus())
        act(() => boton('Pausar').focus())
        await pasa(7)
        await relevo()
        expect(boton('Pausar')).toHaveFocus()
      })

      it('tocar la que ya está a la vista no pausa', async () => {
        await empezar(true)
        await pasa(6)
        clic(mensaje('Respuesta uno'))
        expect(boton('Pausar')).toBeInTheDocument()
      })

      it('el botón de la que está abierta lo dice', async () => {
        await abrir({ ancha: true, menosMovimiento: true })
        await screen.findByText(progreso(8))
        const { viendo, ver } = TEXTOS.detras
        const turno = (texto: string) => within(screen.getByText(texto).closest('li')!)
        expect(turno('Respuesta uno').queryByText(viendo)).toBeNull()
        await userEvent.click(verDetras(1))
        expect(turno('Respuesta uno').getByText(viendo)).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: `${ver} 1` })).toBeNull()
        expect(screen.getAllByText(viendo)).toHaveLength(1)
        // El botón que tenía el foco ya no está: sigue en el panel que abrió.
        expect(screen.getByRole('complementary')).toHaveFocus()
      })

      it('tocar el mensaje abre su detrás; un enlace o un texto seleccionado no', async () => {
        rutas[`/recordings/${fixture.id}.json`] = () =>
          Response.json({ ...conOrquestador, id: fixture.id })
        await abrir({ ancha: true, menosMovimiento: true })
        const enlace = await screen.findByRole('link', { name: /«Tiempo de respuesta»/ })
        const pregunta = enlace.closest('li[id]')!.querySelector('[class*="texto"]')!.textContent!
        const abierta = () => detrasDe() === pregunta
        const globo = enlace.closest('[class*="globo"]')!
        enlace.addEventListener('click', (evento) => evento.preventDefault())

        await userEvent.click(enlace)
        expect(abierta()).toBe(false)
        const seleccion = vi.spyOn(window, 'getSelection')
        seleccion.mockReturnValue({ toString: () => 'un trozo' } as Selection)
        clic(globo)
        expect(abierta()).toBe(false)
        seleccion.mockRestore()
        clic(globo)
        expect(abierta()).toBe(true)
        // Para teclado y lector de pantalla está el botón.
        expect(globo).not.toHaveAttribute('role')
        expect(globo).not.toHaveAttribute('tabindex')
      })

      it('el panel acompaña por dentro al último paso, sin mover la página', async () => {
        const deLaPagina = vi.fn()
        vi.stubGlobal('scrollBy', deLaPagina)
        vi.stubGlobal('scrollTo', deLaPagina)
        await empezar(true)
        await pasa(2)
        const panel = screen.getByRole('complementary')
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
          this: HTMLElement,
        ) {
          return new DOMRect(0, 0, 0, this === panel ? 500 : 620 - panel.scrollTop)
        })
        expect(panel.scrollTop).toBe(0)
        await pasa(3)
        expect(panel.scrollTop).toBe(120)
        // Una pregunta nueva, o una anterior, se ve desde el comienzo.
        await pasa(5)
        // Escribir la siguiente no le agrega pasos a la que se ve.
        panel.scrollTop = 40
        await pasa(6)
        expect(panel.scrollTop).toBe(40)
        await pasa(7)
        expect(panel.scrollTop).toBe(120)
        clic(verDetras(1))
        // Lo que sale no se mueve; lo nuevo ya entra desde su comienzo.
        expect(panel.scrollTop).toBe(120)
        await relevo()
        expect(panel.scrollTop).toBe(0)
        expect(deLaPagina).not.toHaveBeenCalled()
      })
    })

    it('una pregunta grabada no arrastra a quien subió a leer', async () => {
      const deLaPagina = vigilarPagina()
      medirHilo()
      await empezar(false)
      deLaPagina.mockClear() // Abrir la página la deja arriba.
      await pasa(3)
      expect(elHilo().scrollTop).toBe(HILO_AL_FINAL)
      desplazar(elHilo(), 300)
      await pasa(7)
      expect(screen.getByText('Pregunta dos')).toBeInTheDocument()
      expect(elHilo().scrollTop).toBe(300)
      expect(deLaPagina).not.toHaveBeenCalled()
    })

    it.each([
      ['ancho', true],
      ['angosto', false],
    ])('reiniciar olvida la que se había elegido, en %s', async (_, ancha) => {
      await empezar(ancha)
      await pasa(7)
      clic(verDetras(1))
      clic(boton('Reiniciar'))
      // En angosto, la hoja termina de bajar; en ancho, el panel anterior termina de salir.
      await act(() => vi.advanceTimersByTimeAsync(ancha ? SALIDA_MS.pantalla : SALIDA_MS.hoja))
      expect(buscarDetras()).toBeNull()
      expect(document.querySelector('dialog')).toBeNull()
      await pasa(5)
      expect(detrasDe()).toBe(ancha ? 'Pregunta uno' : undefined)
      await pasa(7)
      expect(detrasDe()).toBe(ancha ? 'Pregunta dos' : undefined)
    })

    describe('en pantallas angostas', () => {
      it('nada se abre solo', async () => {
        await empezar(false)
        await pasa(8)
        await act(() => vi.advanceTimersByTimeAsync(60_000))
        expect(buscarDetras()).toBeNull()
        expect(screen.queryByRole('region', { name: /Recorrido/ })).toBeNull()
        expect(verDetras(2)).toHaveAttribute('aria-haspopup', 'dialog')
      })

      const cerrar = () => clic(boton(TEXTOS.detras.cerrar))
      const bajar = () => act(() => vi.advanceTimersByTimeAsync(SALIDA_MS.hoja))
      const resaltados = () => document.querySelectorAll('[class*="activo"]')

      it('el botón abre la hoja y pausa; al cerrar, el foco vuelve al botón', async () => {
        await empezar(false)
        await pasa(7)
        clic(verDetras(1))
        expect(boton('Reproducir')).toBeInTheDocument()
        expect(buscarHoja()).toContainElement(buscarDetras())
        expect(detrasDe()).toBe('Pregunta uno')
        // El diagrama ya está desplegado y quieto.
        expect(recorrido(1).getByRole('button', { name: /Herramienta x/ })).toBeInTheDocument()
        expect(enMovimiento()).toBe(0)
        expect(resaltados()).toHaveLength(1)
        expect(resaltados()[0]).toContainElement(screen.getByText('Respuesta uno'))

        cerrar()
        expect(resaltados()).toHaveLength(0)
        expect(detrasDe()).toBe('Pregunta uno')
        await bajar()
        expect(buscarHoja()).toBeNull()
        expect(verDetras(1)).toHaveFocus()

        clic(boton('Ir al final'))
        clic(verDetras(2))
        expect(detrasDe()).toBe('Pregunta dos')
      })

      it('tocar el mensaje también la abre', async () => {
        await empezar(false)
        await pasa(6)
        clic(mensaje('Respuesta uno'))
        expect(buscarHoja()).toContainElement(buscarDetras())
        expect(boton('Reproducir')).toBeInTheDocument()
        // El globo no recibe el foco: al cerrar queda en el botón que hace lo mismo.
        cerrar()
        await bajar()
        expect(verDetras(1)).toHaveFocus()
      })

      it('al girar a ancha con la hoja abierta, la respuesta sigue en la columna y no queda ningún diálogo', async () => {
        await empezar(false)
        await pasa(7)
        clic(verDetras(1))
        const hoja = buscarHoja() as HTMLDialogElement
        girar(true)
        await act(() => vi.advanceTimersByTimeAsync(SALIDA_MS.hoja))
        expect(document.querySelector('dialog')).toBeNull()
        // Quitarlo sin cerrarlo dejaría la página bloqueada en algún navegador.
        expect(hoja.open).toBe(false)
        expect(screen.getByRole('complementary')).toContainElement(buscarDetras())
        expect(detrasDe()).toBe('Pregunta uno')
        // El botón que la abrió ya no está.
        expect(screen.getByRole('complementary')).toHaveFocus()
      })

      it('si la hoja aparece al girar, la grabación se detiene', async () => {
        await empezar(true)
        await pasa(7)
        // La elegida sigue a la vista hasta el próximo paso, aunque ya se esté reproduciendo.
        clic(verDetras(1))
        clic(boton('Reproducir'))
        girar(false)
        expect(buscarHoja()).toBeInTheDocument()
        expect(boton('Reproducir')).toBeInTheDocument()
        await act(() => vi.advanceTimersByTimeAsync(60_000))
        expect(screen.getByText(progreso(7))).toBeInTheDocument()
      })

      it('al girar mientras baja no queda ningún diálogo', async () => {
        await empezar(false)
        await pasa(7)
        clic(verDetras(1))
        cerrar()
        girar(true)
        expect(document.querySelector('dialog')).toBeNull()
        expect(detrasDe()).toBe('Pregunta dos')
      })

      it('al cambiar de ancha a angosta conserva la respuesta elegida', async () => {
        await empezar(true)
        await pasa(7)
        clic(verDetras(1))
        girar(false)
        expect(buscarHoja()).toContainElement(buscarDetras())
        expect(detrasDe()).toBe('Pregunta uno')
        girar(true)
        expect(detrasDe()).toBe('Pregunta uno')
        girar(false)
        cerrar()
        await bajar()
        expect(buscarHoja()).toBeNull()
      })

      it('sin elegir ninguna, al angostarse no abre nada', async () => {
        await empezar(true)
        await pasa(6)
        expect(buscarDetras()).toBeInTheDocument()
        girar(false)
        expect(buscarDetras()).toBeNull()
      })
    })
  })

  describe('animación del recorrido', () => {
    async function hastaLaHerramienta() {
      vi.useFakeTimers()
      await abrir({ ancha: true })
      await act(() => vi.advanceTimersByTimeAsync(0))
      await pasa(3)
    }
    const seccion = () => screen.getByRole('region', { name: /Recorrido/ })

    it('anima solo lo último que llegó', async () => {
      await hastaLaHerramienta()
      expect(document.querySelectorAll('[data-de]')).toHaveLength(1)
      expect(document.querySelector('[data-de]')).toHaveAttribute('data-a', 'accion-0')
    })

    it('pausar la congela y seguir la reanuda', async () => {
      await hastaLaHerramienta()
      const antes = enMovimiento()
      act(() => boton('Pausar').click())
      expect(seccion().className).toMatch(/pausado/)
      await act(() => vi.advanceTimersByTimeAsync(60_000))
      expect(enMovimiento()).toBe(antes)
      act(() => boton('Reproducir').click())
      expect(seccion().className).not.toMatch(/pausado/)
    })

    it('reiniciar la limpia', async () => {
      await hastaLaHerramienta()
      const pulso = document.querySelector('[data-de]')
      act(() => boton('Reiniciar').click())
      await relevo()
      expect(pulso).not.toBeInTheDocument()
      expect(document.querySelector('[data-paso^="accion-"]')).toBeNull()
      expect(document.querySelector('[data-de]')).toBeNull()
    })

    it('ir al final la muestra completa y quieta', async () => {
      await hastaLaHerramienta()
      act(() => boton('Ir al final').click())
      expect(screen.getByText(progreso(8))).toBeInTheDocument()
      await relevo()
      expect(enMovimiento()).toBe(0)
      expect(document.querySelector('[class*="espera"][aria-hidden]')).toBeNull()
    })

    it('cambiar el ancho de la ventana no la repite', async () => {
      await hastaLaHerramienta()
      expect(enMovimiento()).toBeGreaterThan(0)
      girar(false)
      girar(true)
      expect(document.querySelector('[data-paso="accion-0"]')).toBeInTheDocument()
      expect(enMovimiento()).toBe(0)
    })

    it('con movimiento reducido no hay nada que animar', async () => {
      await abrir({ ancha: true, menosMovimiento: true })
      expect(await screen.findByText(progreso(8))).toBeInTheDocument()
      expect(enMovimiento()).toBe(0)
    })
  })

  it('distingue una grabación inválida de una falla de red y permite reintentar', async () => {
    rutas[`/recordings/${fixture.id}.json`] = () => Response.json({ ...grabacion, version: 2 })
    await abrir()
    expect(await screen.findByRole('alert')).toHaveTextContent(TEXTOS.grabacion.errorInvalida)
    rutas[`/recordings/${fixture.id}.json`] = () => Promise.reject(new TypeError('red'))
    await userEvent.click(boton(TEXTOS.grabacion.reintentar))
    expect(await screen.findByText(TEXTOS.grabacion.errorRed)).toBeInTheDocument()
    rutas[`/recordings/${fixture.id}.json`] = () => Response.json(grabacion)
    await userEvent.click(boton(TEXTOS.grabacion.reintentar))
    expect(await screen.findByText('Pregunta uno')).toBeInTheDocument()
  })

  it('avisa si no carga la lista y permite reintentar', async () => {
    const lista = rutas['/recordings/index.json']
    rutas['/recordings/index.json'] = () => Promise.reject(new TypeError('red'))
    await abrir()
    expect(await screen.findByRole('alert')).toHaveTextContent(TEXTOS.grabacion.errorIndice)
    rutas['/recordings/index.json'] = lista
    await userEvent.click(boton(TEXTOS.grabacion.reintentar))
    expect(await screen.findByText('Pregunta uno')).toBeInTheDocument()
  })

  it('sin VITE_API_URL no hay modo en vivo ni peticiones a una API', async () => {
    await abrir()
    await screen.findByText('Pregunta uno')
    expect(screen.queryByRole('radio', { name: TEXTOS.modo.enVivo })).toBeNull()
    for (const [url] of falso.mock.calls) expect(String(url)).toMatch(/^\/recordings\//)
  })

  it('enlaza el archivo original de la conversación que se ve', async () => {
    await abrir()
    const enlace = await screen.findByRole('link', { name: TEXTOS.grabacion.archivo })
    expect(enlace).toHaveAttribute('href', `/recordings/${fixture.id}.json`)
    expect(enlace).not.toHaveAttribute('target')
  })
})

describe('el modo en la dirección', () => {
  beforeEach(() => {
    const otra = { ...resumen, id: 'otra', personaje: andres.nombre }
    rutas['/recordings/index.json'] = () => Response.json([resumen, otra])
    rutas['/recordings/otra.json'] = () => Response.json({ ...grabacion, ...otra })
    rutas[`${API}/health`] = () => Response.json({ estado: 'ok', modo_en_vivo: 'local' })
  })

  const ir = (direccion: string) => window.history.replaceState(null, '', direccion)
  const modo = (nombre: string) => screen.getByRole('radio', { name: nombre })
  const persona = (nombre: string) => screen.getByRole('radio', { name: new RegExp(nombre) })
  const chat = () => screen.findByLabelText(TEXTOS.enVivo.etiqueta)

  it('`modo=en-vivo` abre el chat en vivo sin reescribir la dirección', async () => {
    ir('/demo?modo=en-vivo')
    await abrir({ apiUrl: API })
    expect(await chat()).toBeInTheDocument()
    expect(modo(TEXTOS.modo.enVivo)).toBeChecked()
    expect(window.location.search).toBe('?modo=en-vivo')
  })

  it('cambiar de modo cambia la dirección sin agregar historial y quita la pregunta', async () => {
    ir('/demo?persona=2&pregunta=2')
    const pasos = window.history.length
    await abrir({ apiUrl: API })
    await screen.findByText('Pregunta uno')
    await userEvent.click(modo(TEXTOS.modo.enVivo))
    expect(window.location.search).toBe('?persona=2&modo=en-vivo')
    expect(await chat()).toBeInTheDocument()
    await userEvent.click(modo(TEXTOS.modo.grabada))
    expect(window.location.search).toBe('?persona=2')
    expect(window.history.length).toBe(pasos)
    await salida()
    expect(persona(andres.nombre)).toBeChecked()
    expect(screen.queryByLabelText(TEXTOS.enVivo.etiqueta)).toBeNull()
  })

  it('cambiar de persona conserva el modo', async () => {
    ir('/demo?modo=en-vivo')
    await abrir({ apiUrl: API })
    await chat()
    await userEvent.click(persona(andres.nombre))
    expect(window.location.search).toBe('?persona=2&modo=en-vivo')
    expect(modo(TEXTOS.modo.enVivo)).toBeChecked()
  })

  it.each([
    ['sin API', '', '?persona=2&modo=en-vivo'],
    ['con otro valor', API, '?persona=2&modo=otro'],
  ])('%s se queda en grabada, sin pedirle nada a la API', async (_, apiUrl, busqueda) => {
    ir(`/demo${busqueda}`)
    await abrir({ apiUrl })
    expect(await screen.findByText('Pregunta uno')).toBeInTheDocument()
    expect(persona(andres.nombre)).toBeChecked()
    expect(screen.queryByLabelText(TEXTOS.enVivo.etiqueta)).toBeNull()
    expect(screen.queryByRole('radio', { name: TEXTOS.modo.enVivo, checked: true })).toBeNull()
    expect(screen.queryAllByRole('radio', { name: TEXTOS.modo.enVivo })).toHaveLength(apiUrl ? 1 : 0)
    for (const [url] of falso.mock.calls) expect(String(url)).toMatch(/^\/recordings\//)
    expect(window.location.search).toBe(busqueda)
  })

  it('sigue a la dirección con un enlace y con atrás', async () => {
    await abrir({ apiUrl: API })
    await screen.findByText('Pregunta uno')
    const { navegar } = await import('../api/rutas.ts')
    act(() => navegar('/demo?persona=2&modo=en-vivo'))
    expect(await chat()).toBeInTheDocument()
    expect(persona(andres.nombre)).toBeChecked()
    act(() => window.history.back())
    expect(await screen.findByText('Pregunta uno')).toBeInTheDocument()
    expect(modo(TEXTOS.modo.grabada)).toBeChecked()
    act(() => window.history.forward())
    expect(await chat()).toBeInTheDocument()
  })

  it('sin cupo vuelve a la grabación de la misma persona, también en la dirección', async () => {
    rutas[`${API}/chat`] = () => new Response(sse('sin_cupo', { motivo: 'proveedor' }))
    ir('/demo?persona=2&modo=en-vivo')
    const pasos = window.history.length
    await abrir({ apiUrl: API })
    await userEvent.type(await chat(), 'Hola{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(TEXTOS.sinCupo.motivos.proveedor)
    expect(window.location.search).toBe('?persona=2')
    expect(window.history.length).toBe(pasos)
    expect(persona(andres.nombre)).toBeChecked()
    expect(await screen.findByText('Pregunta uno')).toBeInTheDocument()
    // Sigue mientras se mira otra grabación.
    await userEvent.click(persona(mariana.nombre))
    expect(screen.getByRole('alert')).toHaveTextContent(TEXTOS.sinCupo.motivos.proveedor)
  })

  it.each([
    ['un enlace', async () => (await import('../api/rutas.ts')).navegar('/demo?modo=en-vivo')],
    [
      'atrás',
      // El navegador avisa después: sin esperarlo, `chat` encuentra la conversación que está saliendo.
      () =>
        new Promise<void>((listo) => {
          window.addEventListener('popstate', () => listo(), { once: true })
          window.history.back()
        }),
    ],
  ])('el aviso sin cupo se quita al volver en vivo con %s', async (_, volver) => {
    rutas[`${API}/chat`] = () => new Response(sse('sin_cupo', { motivo: 'proveedor' }))
    await abrir({ apiUrl: API })
    await screen.findByText('Pregunta uno')
    const { navegar } = await import('../api/rutas.ts')
    // La entrada anterior del historial queda en vivo, para volver a ella con atrás.
    act(() => navegar('/demo?modo=en-vivo'))
    act(() => navegar('/demo?persona=1&modo=en-vivo'))
    await userEvent.type(await chat(), 'Hola{Enter}')
    await screen.findByRole('alert')
    await act(volver)
    expect(await chat()).toBeInTheDocument()
    expect(screen.queryByText(TEXTOS.sinCupo.tituloCupo)).toBeNull()
    act(() => navegar('/demo'))
    expect(screen.queryByText(TEXTOS.sinCupo.tituloCupo)).toBeNull()
  })

  it('el código de acceso nunca va en la dirección', async () => {
    const codigo = 'QND-AAAA-BBBB-CCCC'
    rutas[`${API}/health`] = () => Response.json({ estado: 'ok', modo_en_vivo: 'on' })
    rutas[`${API}/acceso`] = () =>
      Response.json({ restantes_codigo: 40, restantes_conversacion: 10 })
    rutas[`${API}/chat`] = () => new Response(sse('sin_cupo', { motivo: 'proveedor' }))
    const direcciones = [
      vi.spyOn(window.history, 'pushState'),
      vi.spyOn(window.history, 'replaceState'),
    ]
    ir('/demo?modo=en-vivo')
    await abrir({ apiUrl: API })
    await userEvent.type(await screen.findByLabelText(TEXTOS.entrada.codigo), codigo)
    await userEvent.click(screen.getByRole('checkbox', { name: TEXTOS.entrada.confirmar }))
    await userEvent.click(boton(TEXTOS.entrada.entrar))
    await chat()
    await userEvent.click(persona(andres.nombre))
    await salida()
    await userEvent.click(modo(TEXTOS.modo.grabada))
    await salida()
    await userEvent.click(modo(TEXTOS.modo.enVivo))
    await salida()
    await userEvent.type(await chat(), 'Hola{Enter}')
    await screen.findByRole('alert')
    const usadas = direcciones.flatMap((espia) => espia.mock.calls.map((llamada) => String(llamada[2])))
    expect(usadas.length).toBeGreaterThan(3)
    for (const direccion of [...usadas, window.location.href]) {
      expect(direccion).not.toContain('QND')
      expect(direccion).not.toContain('codigo')
    }
    direcciones.forEach((espia) => espia.mockRestore())
  })
})

describe('Demo en vivo', () => {
  it('ofrece los tres personajes aunque solo uno tenga grabación', async () => {
    await abrirEnVivo()
    for (const { nombreCorto } of PERSONAJES) {
      expect(screen.getByRole('radio', { name: new RegExp(nombreCorto) })).toBeInTheDocument()
    }
    await userEvent.click(screen.getByRole('radio', { name: new RegExp(andres.nombre) }))
    await userEvent.click(screen.getByRole('radio', { name: TEXTOS.modo.grabada }))
    expect(await screen.findByText('Mariana · al día')).toBeInTheDocument()
  })

  async function abrirEnVivo() {
    await abrir({ apiUrl: API })
    rutas[`${API}/health`] ??= () => Response.json({ estado: 'ok', modo_en_vivo: 'local' })
    await userEvent.click(screen.getByRole('radio', { name: TEXTOS.modo.enVivo }))
    return screen.findByLabelText(TEXTOS.enVivo.etiqueta)
  }

  it('muestra la espera y pinta la respuesta como texto, no como HTML', async () => {
    const flujo = flujoAbierto()
    rutas[`${API}/chat`] = () => flujo.respuesta
    await userEvent.type(await abrirEnVivo(), 'Hola{Enter}')
    expect(screen.getByText(TEXTOS.anuncios.esperando)).toBeInTheDocument()
    expect(boton(TEXTOS.enVivo.detener)).toBeInTheDocument()

    const texto = '<img src=x onerror=alert(1)> **listo**'
    await act(async () => {
      flujo.enviar(sse('respuesta', { texto }))
      flujo.cerrar()
    })
    expect(await screen.findByText(texto)).toBeInTheDocument()
    expect(document.querySelector('img')).toBeNull()
    expect(screen.getByText(TEXTOS.anuncios.respondio(texto))).toHaveAttribute('role', 'status')
  })

  it('al cambiar de personaje cancela la petición y abre otra sesión', async () => {
    const pedidos: RequestInit[] = []
    rutas[`${API}/chat`] = (init) => {
      pedidos.push(init!)
      return flujoAbierto().respuesta
    }
    await userEvent.type(await abrirEnVivo(), 'Hola{Enter}')
    await userEvent.click(screen.getByRole('radio', { name: new RegExp(andres.nombre) }))
    await salida()
    expect(pedidos[0].signal?.aborted).toBe(true)
    await userEvent.type(screen.getByLabelText(TEXTOS.enVivo.etiqueta), 'Buenas{Enter}')
    const [uno, dos] = pedidos.map(({ body }) => JSON.parse(String(body)))
    expect([uno.persona_id, dos.persona_id]).toEqual([1, 2])
    expect(dos.session_id).not.toBe(uno.session_id)
  })

  it('un sin cupo que llega mientras la conversación sale no deshace lo elegido', async () => {
    const flujo = flujoAbierto()
    rutas[`${API}/chat`] = () => flujo.respuesta
    await userEvent.type(await abrirEnVivo(), 'Hola{Enter}')
    act(() => screen.getByRole('radio', { name: new RegExp(andres.nombre) }).click())
    await act(async () => {
      flujo.enviar(sse('sin_cupo', { motivo: 'proveedor' }))
      flujo.cerrar()
      // Lo que tarda en leerse el flujo, bien antes de que la conversación termine de salir.
      await new Promise((listo) => setTimeout(listo, SALIDA_MS.pantalla / 3))
    })
    // Llegó a la conversación que sale, todavía montada.
    expect(document.querySelector('[inert]')).toHaveTextContent(TEXTOS.sinCupo.motivos.proveedor)
    await salida()
    expect(window.location.search).toBe('?persona=2&modo=en-vivo')
    expect(screen.queryByText(TEXTOS.sinCupo.tituloCupo)).toBeNull()
  })

  it('un sin cupo que llega mientras la página sale no devuelve a la demo', async () => {
    vi.stubGlobal('scrollTo', vi.fn())
    window.history.replaceState(null, '', '/demo?persona=1&modo=en-vivo')
    const flujo = flujoAbierto()
    rutas[`${API}/health`] = () => Response.json({ estado: 'ok', modo_en_vivo: 'local' })
    rutas[`${API}/chat`] = () => flujo.respuesta
    await abrir({ apiUrl: API, sitio: true })
    await userEvent.type(
      await screen.findByLabelText(TEXTOS.enVivo.etiqueta, {}, { timeout: 5000 }),
      'Hola{Enter}',
    )
    act(() => screen.getByRole('link', { name: TEXTOS.menu.inicio }).click())
    expect(window.location.pathname).toBe('/')
    await act(async () => {
      flujo.enviar(sse('sin_cupo', { motivo: 'proveedor' }))
      flujo.cerrar()
      await new Promise((listo) => setTimeout(listo, SALIDA_MS.pantalla / 3))
    })
    // Llegó a la página que sale, todavía montada.
    expect(document.querySelector('[inert]')).toHaveTextContent(TEXTOS.sinCupo.motivos.proveedor)
    expect(window.location.pathname + window.location.search).toBe('/')
    await salida()
    expect(window.location.pathname + window.location.search).toBe('/')
    expect(screen.queryByText(TEXTOS.sinCupo.tituloCupo)).toBeNull()
  })

  it('volver en vivo antes de que salga la conversación sin cupo abre otra', async () => {
    const flujo = flujoAbierto()
    rutas[`${API}/chat`] = () => flujo.respuesta
    await userEvent.type(await abrirEnVivo(), 'Hola{Enter}')
    // Con el reloj de la salida quieto, la vuelta cae siempre dentro de ella.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await act(async () => {
      flujo.enviar(sse('sin_cupo', { motivo: 'proveedor' }))
      flujo.cerrar()
      // El flujo se lee en varias vueltas; `setInterval` sigue siendo el de verdad.
      for (let vuelta = 0; vuelta < 20; vuelta++) {
        await new Promise<void>((listo) => {
          const reloj = setInterval(() => listo(clearInterval(reloj)), 0)
        })
      }
    })
    expect(window.location.search).toBe('?persona=1')
    expect(document.querySelector('[inert]')).toHaveTextContent(TEXTOS.sinCupo.motivos.proveedor)

    act(() => screen.getByRole('radio', { name: TEXTOS.modo.enVivo }).click())
    await act(() => vi.advanceTimersByTimeAsync(SALIDA_MS.pantalla))
    expect(window.location.search).toBe('?persona=1&modo=en-vivo')
    expect(screen.queryByText(TEXTOS.sinCupo.tituloCupo)).toBeNull()
    expect(screen.queryByText('Hola')).toBeNull()
  })

  it('sin cupo vuelve a la grabación con un aviso', async () => {
    rutas[`${API}/chat`] = () => new Response(sse('sin_cupo', { motivo: 'proveedor' }))
    await userEvent.type(await abrirEnVivo(), 'Hola{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(TEXTOS.sinCupo.motivos.proveedor)
    expect(await screen.findByText('Pregunta uno')).toBeInTheDocument()
  })

  it('dice que la API está apagada', async () => {
    rutas[`${API}/chat`] = () => Promise.reject(new TypeError('red'))
    await userEvent.type(await abrirEnVivo(), 'Hola{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(TEXTOS.enVivo.apagadaTitulo)
  })

  describe('con código', () => {
    const salud = (modo: string) => () => Response.json({ estado: 'ok', modo_en_vivo: modo })
    const respuesta = (codigo: number, conversacion: number) => () =>
      new Response(sse('respuesta', { texto: `Quedan ${codigo}` }), {
        headers: {
          'X-Restantes-Codigo': String(codigo),
          'X-Restantes-Conversacion': String(conversacion),
        },
      })

    async function entrar(codigo = 'QND-AAAA-BBBB-CCCC') {
      await abrir({ apiUrl: API })
      await userEvent.click(screen.getByRole('radio', { name: TEXTOS.modo.enVivo }))
      await userEvent.type(await screen.findByLabelText(TEXTOS.entrada.codigo), codigo)
      await userEvent.click(screen.getByRole('checkbox', { name: TEXTOS.entrada.confirmar }))
      await userEvent.click(boton(TEXTOS.entrada.entrar))
    }

    beforeEach(() => {
      rutas[`${API}/health`] = salud('on')
      rutas[`${API}/acceso`] = () =>
        Response.json({ restantes_codigo: 40, restantes_conversacion: 10 })
    })

    it('dice cómo pedir un código', async () => {
      window.history.replaceState(null, '', '/demo?modo=en-vivo')
      await abrir({ apiUrl: API })
      const pedir = await screen.findByRole('link', { name: /^Pídemelo por LinkedIn/ })
      expect(pedir.closest('form')).toHaveTextContent('¿No tienes código? Pídemelo por LinkedIn')
      expect(pedir).toHaveAttribute('href', AUTOR.linkedin)
      expect(pedir).toHaveAttribute('target', '_blank')
      expect(pedir).toHaveAttribute('rel', 'noopener')
      expect(pedir).toHaveAccessibleName(/otra pestaña/)
    })

    it('dice que es una demo y no entra sin aceptar', async () => {
      await abrir({ apiUrl: API })
      await userEvent.click(screen.getByRole('radio', { name: TEXTOS.modo.enVivo }))
      expect(await screen.findByRole('heading', { name: 'Esto es una demo' })).toBeInTheDocument()
      await userEvent.type(screen.getByLabelText(TEXTOS.entrada.codigo), 'QND{Enter}')
      expect(falso.mock.calls.map(([url]) => url)).not.toContain(`${API}/acceso`)
    })

    it('explica por qué no sirve un código y deja corregirlo', async () => {
      const bien = rutas[`${API}/acceso`]
      rutas[`${API}/acceso`] = () => Response.json({ motivo: 'codigo_vencido' }, { status: 403 })
      await entrar()
      expect(await screen.findByRole('alert')).toHaveTextContent(
        TEXTOS.sinCupo.motivos.codigo_vencido,
      )
      rutas[`${API}/acceso`] = bien
      await userEvent.click(boton(TEXTOS.entrada.entrar))
      expect(await screen.findByLabelText(TEXTOS.enVivo.etiqueta)).toBeInTheDocument()
    })

    it('envía el código, cuenta lo que queda y lo conserva al cambiar de persona', async () => {
      const cuerpos: string[] = []
      rutas[`${API}/chat`] = (init) => {
        cuerpos.push(String(init?.body))
        return respuesta(39, 9)()
      }
      await entrar()
      await userEvent.type(await screen.findByLabelText(TEXTOS.enVivo.etiqueta), 'Hola{Enter}')
      const queda = (codigo: number, conversacion: number) =>
        screen.findByText(new RegExp(TEXTOS.enVivo.restantes({ codigo, conversacion })))
      expect(await queda(39, 9)).toBeInTheDocument()
      expect(JSON.parse(cuerpos[0]).codigo_acceso).toBe('QND-AAAA-BBBB-CCCC')
      await userEvent.click(boton(TEXTOS.enVivo.nueva))
      expect(await queda(39, 10)).toBeInTheDocument()
      await userEvent.click(screen.getByRole('radio', { name: new RegExp(andres.nombre) }))
      await salida()
      expect(await queda(39, 10)).toBeInTheDocument()
    })

    it('elegir otra persona en la entrada no borra lo escrito ni vuelve a consultar', async () => {
      await abrir({ apiUrl: API })
      await userEvent.click(screen.getByRole('radio', { name: TEXTOS.modo.enVivo }))
      const campo = await screen.findByLabelText(TEXTOS.entrada.codigo)
      await userEvent.type(campo, 'QND-AAAA')
      await userEvent.click(screen.getByRole('checkbox', { name: TEXTOS.entrada.confirmar }))

      await userEvent.click(screen.getByRole('radio', { name: new RegExp(andres.nombre) }))
      await salida()
      expect(screen.getByLabelText(TEXTOS.entrada.codigo)).toBe(campo)
      expect(campo).toHaveValue('QND-AAAA')
      expect(screen.getByRole('checkbox', { name: TEXTOS.entrada.confirmar })).toBeChecked()
      expect(falso.mock.calls.filter(([url]) => url === `${API}/health`)).toHaveLength(1)
    })

    it('un código aceptado tras cambiar de persona abre el chat de la elegida', async () => {
      let aceptar = () => {}
      rutas[`${API}/acceso`] = () =>
        new Promise((listo) => {
          aceptar = () =>
            listo(Response.json({ restantes_codigo: 40, restantes_conversacion: 10 }))
        })
      await entrar()
      await userEvent.click(screen.getByRole('radio', { name: new RegExp(andres.nombre) }))
      await salida()
      await act(async () => aceptar())
      expect(
        await screen.findByText(TEXTOS.enVivo.demoTitulo(andres.nombreCorto)),
      ).toBeInTheDocument()
      expect(screen.queryByText(TEXTOS.enVivo.demoTitulo(mariana.nombreCorto))).toBeNull()
    })

    it('antes de conversar aclara que es una demo y a nombre de quién se habla', async () => {
      await entrar()
      for (const { nombreCorto, nombre } of [mariana, andres]) {
        await userEvent.click(screen.getByRole('radio', { name: new RegExp(nombre) }))
        expect(await screen.findByText(TEXTOS.enVivo.demoTitulo(nombreCorto))).toBeInTheDocument()
        expect(screen.getByText(TEXTOS.enVivo.demo(nombreCorto))).toBeInTheDocument()
      }
    })

    it('muestra los créditos de la persona con los datos de hoy', async () => {
      const cuerpos: string[] = []
      rutas[`${API}/ficha`] = (init) => {
        cuerpos.push(String(init?.body))
        return Response.json(contexto)
      }
      await entrar()
      expect(await screen.findByText(TEXTOS.ficha.abrir)).toBeInTheDocument()
      expect(screen.getAllByText(contexto.saldo_total)).not.toHaveLength(0)
      expect(JSON.parse(cuerpos[0])).toEqual({
        persona_id: mariana.personaId,
        codigo_acceso: 'QND-AAAA-BBBB-CCCC',
      })
    })

    it('al tope de la conversación sigue en vivo y ofrece empezar otra', async () => {
      rutas[`${API}/chat`] = () => new Response(sse('sin_cupo', { motivo: 'tope_conversacion' }))
      await entrar()
      await userEvent.type(await screen.findByLabelText(TEXTOS.enVivo.etiqueta), 'Hola{Enter}')
      expect(await screen.findByRole('alert')).toHaveTextContent(TEXTOS.enVivo.topeTitulo)
      expect(boton(TEXTOS.enVivo.nueva)).toBeInTheDocument()
      // Su firma reemplaza a la de quien esperaba.
      expect(await screen.findByText('Mensaje automático')).toBeInTheDocument()
      expect(autores()).toEqual(['Mensaje automático'])
      const { titulo, motivos } = TEXTOS.sinCupo
      const mensaje = screen.getByText('Mensaje automático').closest('li')
      expect(mensaje).toHaveTextContent(titulo)
      expect(mensaje).toHaveTextContent(motivos.tope_conversacion)
    })

    it('si se agota el modelo avisa que es una demo y no vuelve a pedir el código', async () => {
      rutas[`${API}/chat`] = () => new Response(sse('sin_cupo', { motivo: 'proveedor' }))
      await entrar()
      await userEvent.type(await screen.findByLabelText(TEXTOS.enVivo.etiqueta), 'Hola{Enter}')
      const aviso = await screen.findByText(TEXTOS.sinCupo.tituloCupo)
      expect(aviso.parentElement).toHaveTextContent(TEXTOS.sinCupo.motivos.proveedor)
      await salida()
      await userEvent.click(screen.getByRole('radio', { name: TEXTOS.modo.enVivo }))
      expect(await screen.findByLabelText(TEXTOS.enVivo.etiqueta)).toBeInTheDocument()
    })

    it('apagado no pide código', async () => {
      rutas[`${API}/health`] = salud('off')
      await abrir({ apiUrl: API })
      await userEvent.click(screen.getByRole('radio', { name: TEXTOS.modo.enVivo }))
      expect(await screen.findByRole('alert')).toHaveTextContent(TEXTOS.sinCupo.motivos.apagado)
      expect(screen.queryByLabelText(TEXTOS.entrada.codigo)).toBeNull()
    })
  })
})
