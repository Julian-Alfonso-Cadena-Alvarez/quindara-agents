import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import { PERSONAJES } from '../contenido/personajes.ts'
import { TEXTOS } from '../contenido/textos.ts'
import { contexto } from '../pruebas/contexto.ts'
import {
  desplazar,
  elHilo,
  HILO_AL_FINAL,
  medirHilo,
  vigilarPagina,
} from '../pruebas/desplazar.ts'
import { flujoAbierto, sse } from '../pruebas/flujo.ts'
import { DemoEnVivo } from './DemoEnVivo.tsx'

const API = 'http://localhost:8000'
const andres = PERSONAJES[1]
const textos = TEXTOS.asesor

const ACUERDO = {
  id: 12,
  credito_id: 3,
  producto: 'Libre inversión',
  valor_vencido: { valor: '900000.00', texto: '$ 900.000' },
  dias_mora: 45,
  dias_mora_maximo: 90,
  cuotas_propuestas: 6,
  valor_cuota: { valor: '150000.00', texto: '$ 150.000' },
  estado: 'pendiente',
}
const PEDIDO =
  sse('pendiente_aprobacion', { tipo: 'acuerdo', id: 12 }) + sse('respuesta', { texto: 'Lo pedí.' })

let rutas: Record<string, (init?: RequestInit) => Response | Promise<Response>>
const falso = vi.fn<typeof fetch>(async (url, init) => {
  const ruta = rutas[String(url).replace(API, '')]
  return ruta ? ruta(init) : new Response('', { status: 404 })
})
const cuerpos = (ruta: string) =>
  falso.mock.calls.filter(([url]) => url === API + ruta).map(([, init]) => init)

const boton = (name: string) => screen.getByRole('button', { name })
const buscarAviso = () => screen.queryByRole('button', { name: textos.aviso })

let ancha = false
let menosMovimiento = true

beforeEach(() => {
  ancha = false
  menosMovimiento = true
  rutas = {
    '/chat': () => new Response(PEDIDO),
    '/acuerdos/12': () => Response.json(ACUERDO),
    '/acuerdos/12/aprobar': (init) => {
      const { decision } = JSON.parse(String(init!.body)) as { decision: string }
      return Response.json({ ...ACUERDO, estado: decision === 'aprobar' ? 'aprobado' : 'rechazado' })
    },
  }
  falso.mockClear()
  vi.stubGlobal('fetch', falso)
  vi.stubGlobal('matchMedia', (consulta: string) => ({
    matches: consulta.includes('motion') ? menosMovimiento : ancha,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
})

function abrir() {
  render(
    <DemoEnVivo
      apiUrl={API}
      personaje={andres}
      acceso={{ codigo: null, restantes: null }}
      onRestantes={() => {}}
      onSinCupo={() => {}}
    />,
  )
}

async function escribir(mensaje = 'Hagámoslo en 6 cuotas') {
  await userEvent.type(screen.getByLabelText(TEXTOS.enVivo.etiqueta), `${mensaje}{Enter}`)
}

async function abrirTarjeta() {
  abrir()
  await escribir()
  await userEvent.click(await screen.findByRole('button', { name: textos.aviso }))
  return within(screen.getByRole('dialog', { name: textos.titulo }))
}

describe('Rol de asesor', () => {
  it('avisa solo cuando ya se puede leer la respuesta', async () => {
    const flujo = flujoAbierto()
    rutas['/chat'] = () => flujo.respuesta
    abrir()
    await escribir()
    await act(async () => flujo.enviar(sse('pendiente_aprobacion', { tipo: 'acuerdo', id: 12 })))
    expect(buscarAviso()).toBeNull()
    await act(async () => {
      flujo.enviar(sse('respuesta', { texto: 'Lo pedí.' }))
      flujo.cerrar()
    })
    expect(await screen.findByRole('button', { name: textos.aviso })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText(textos.anuncio)).toHaveAttribute('role', 'status')
  })

  it('no avisa por otro tipo de solicitud', async () => {
    rutas['/chat'] = () => new Response(PEDIDO.replace('"acuerdo"', '"vacaciones"'))
    abrir()
    await escribir()
    expect(await screen.findByText('Lo pedí.')).toBeInTheDocument()
    expect(buscarAviso()).toBeNull()
  })

  it('muestra la solicitud con las cifras de la API', async () => {
    const tarjeta = await abrirTarjeta()
    expect(screen.getByRole('heading', { name: textos.titulo })).toHaveFocus()
    expect(tarjeta.getByText(textos.explicacion(andres.nombreCorto))).toBeInTheDocument()
    expect(await tarjeta.findByText('$ 900.000')).toBeInTheDocument()
    expect(tarjeta.getByText('6 cuotas de $ 150.000')).toBeInTheDocument()
    expect(tarjeta.getByText(textos.regla(45, 90))).toBeInTheDocument()
  })

  it.each([
    ['aprobar', 'aprobado'],
    ['rechazar', 'rechazado'],
  ] as const)('%s con la sesión de la conversación', async (decision, estado) => {
    await abrirTarjeta()
    await userEvent.click(await screen.findByRole('button', { name: textos[decision] }))
    expect(await screen.findByText(textos.decidiste[estado](12))).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: textos.vuelves(andres.nombreCorto) })).toBeVisible()
    const [pedido] = cuerpos('/acuerdos/12/aprobar')
    const chat = JSON.parse(String(cuerpos('/chat')[0]!.body)) as { session_id: string }
    expect(JSON.parse(String(pedido!.body))).toEqual({ decision })
    expect(new Headers(pedido!.headers).get('X-Session-Id')).toBe(chat.session_id)

    await userEvent.click(boton(textos.cerrar))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(buscarAviso()).toBeNull()
    expect(screen.getByText(textos.enElChat[estado](12))).toBeInTheDocument()
  })

  it('decidir después, o Escape, vuelve al aviso', async () => {
    await abrirTarjeta()
    await userEvent.click(boton(textos.despues))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(buscarAviso()).toHaveFocus()
    await userEvent.click(boton(textos.aviso))
    await userEvent.keyboard('{Escape}')
    expect(buscarAviso()).toHaveFocus()
    expect(cuerpos('/acuerdos/12/aprobar')).toHaveLength(0)
  })

  it('al decidir se le puede preguntar al agente', async () => {
    await abrirTarjeta()
    await userEvent.click(await screen.findByRole('button', { name: textos.aprobar }))
    rutas['/chat'] = () => new Response(sse('respuesta', { texto: 'Está aprobado.' }))
    await userEvent.click(await screen.findByRole('button', { name: textos.preguntar }))
    expect(await screen.findByText('Está aprobado.')).toBeInTheDocument()
    expect(screen.getByText(textos.pregunta)).toBeInTheDocument()
    expect(buscarAviso()).toBeNull()
  })

  it('si falla lo dice y deja reintentar', async () => {
    rutas['/acuerdos/12'] = () => Promise.reject(new TypeError('red'))
    const tarjeta = await abrirTarjeta()
    expect(await tarjeta.findByRole('alert')).toBeInTheDocument()
    expect(tarjeta.queryByRole('button', { name: textos.aprobar })).toBeNull()
    rutas['/acuerdos/12'] = () => Response.json(ACUERDO)
    await userEvent.click(boton(textos.reintentar))
    rutas['/acuerdos/12/aprobar'] = () => new Response('', { status: 500 })
    await userEvent.click(await screen.findByRole('button', { name: textos.aprobar }))
    expect(await tarjeta.findByRole('alert')).toHaveTextContent('500')
    expect(boton(textos.aprobar)).toBeInTheDocument()
  })

  it('si ya estaba decidida muestra lo que se decidió', async () => {
    await abrirTarjeta()
    rutas['/acuerdos/12/aprobar'] = () => new Response('', { status: 409 })
    rutas['/acuerdos/12'] = () => Response.json({ ...ACUERDO, estado: 'rechazado' })
    await userEvent.click(await screen.findByRole('button', { name: textos.aprobar }))
    expect(await screen.findByText(textos.decidiste.rechazado(12))).toBeInTheDocument()
  })

  it('otra conversación no hereda la solicitud', async () => {
    abrir()
    await escribir()
    await screen.findByRole('button', { name: textos.aviso })
    await userEvent.click(boton(TEXTOS.enVivo.nueva))
    expect(buscarAviso()).toBeNull()
  })
})

describe('La espera', () => {
  const { espera, elige } = TEXTOS.conversacion.estado
  const puntos = () => document.querySelectorAll('[class*="puntos"]')
  const estados = () =>
    [...document.querySelectorAll('header p')]
      .filter((p) => !p.closest('[aria-hidden]'))
      .map((p) => p.textContent)

  async function esperar() {
    const flujo = flujoAbierto()
    rutas['/chat'] = () => flujo.respuesta
    abrir()
    await escribir()
    await act(async () => flujo.enviar(sse('agente_activo', { agente: 'cobranza' })))
    expect(puntos()).toHaveLength(1)
    expect(estados()).toContain(espera)
    return flujo
  }

  describe.each([
    ['con menos movimiento', true],
    ['con movimiento', false],
  ])('%s', (_, menos) => {
    beforeEach(() => {
      menosMovimiento = menos
    })

    async function terminada() {
      // El encabezado lo dice ya; lo anterior, si se funde, queda debajo.
      expect(estados()).toContain(elige)
      expect(estados()).not.toContain(espera)
      // La espera sale sola: ya no se lee ni cuenta como mensaje pendiente.
      if (menos) expect(puntos()).toHaveLength(0)
      else expect(puntos()[0].closest('[inert]')).not.toBeNull()
      await waitFor(() => expect(puntos()).toHaveLength(0))
      await waitFor(() => expect(screen.queryByText(espera)).toBeNull())
      expect(estados()).toContain(elige)
      expect(screen.getByText('Hagámoslo en 6 cuotas')).toBeInTheDocument()
    }

    it('al detener, los puntos se van y el encabezado deja de esperar', async () => {
      await esperar()
      await userEvent.click(boton(TEXTOS.enVivo.detener))
      const nota = screen.getByText(TEXTOS.enVivo.cancelado)
      expect(nota).toHaveAttribute('role', 'status')
      expect(nota.closest('[class*="_abre"]')).not.toBeNull()
      await terminada()
    })

    it('si falla la red, los puntos se van y el encabezado deja de esperar', async () => {
      const flujo = await esperar()
      await act(async () => flujo.cortar())
      const alerta = screen.getByRole('alert')
      expect(alerta.closest('[class*="_abre"]')).not.toBeNull()
      await terminada()
    })
  })

  it('lo que decide el asesor se abre, y sin decisión no ocupa lugar', async () => {
    abrir()
    await escribir()
    const turno = (await screen.findByText('Lo pedí.')).closest('li')!
    const vacios = [...turno.querySelectorAll('div')].filter((e) => e.childNodes.length === 0)
    expect(vacios).toEqual([])
    await userEvent.click(await screen.findByRole('button', { name: textos.aviso }))
    await userEvent.click(await screen.findByRole('button', { name: textos.aprobar }))
    const decision = await screen.findByText(textos.enElChat.aprobado(12))
    expect(decision.closest('[class*="_abre"]')).not.toBeNull()
  })
})

it('si falla la descarga del certificado, el error queda a la vista en el hilo', async () => {
  const deLaPagina = vigilarPagina()
  const certificado = {
    agente: 'cobranza',
    nombre: 'generar_certificado_pdf',
    argumentos_sin_pii: { credito_id: 3 },
    resultado_resumido: 'Certificado listo',
  }
  rutas['/chat'] = () =>
    new Response(sse('herramienta', certificado) + sse('respuesta', { texto: 'Listo.' }))
  abrir()
  elHilo().style.overflowY = 'auto'
  await escribir()
  const descargar = await screen.findByRole('button', { name: TEXTOS.enVivo.descargar })
  // El hilo mide 400 px y el error sale justo debajo.
  const medida = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
  onTestFinished(() => medida.mockRestore())
  medida.mockImplementation(function (this: HTMLElement) {
    if (this.role !== 'alert') return new DOMRect(0, 0, 0, 400)
    return new DOMRect(0, 400 - elHilo().scrollTop, 0, 60)
  })
  elHilo().scrollTop = 0
  await userEvent.click(descargar)
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(elHilo().scrollTop).toBe(60)
  expect(deLaPagina).not.toHaveBeenCalled()
})

describe('El detrás de la respuesta', () => {
  const verDetras = (pregunta: number) => boton(`${TEXTOS.detras.ver} ${pregunta}`)
  const buscarDetras = () => screen.queryByRole('region', { name: TEXTOS.detras.titulo })
  const caja = (clave: string) => document.querySelector(`[data-paso="${clave}"]`)
  const activo = sse('agente_activo', { agente: 'cobranza' })

  it('si la ficha falla, el chat y el detrás siguen', async () => {
    rutas['/ficha'] = () => new Response('', { status: 500 })
    const herramienta = {
      agente: 'cobranza',
      nombre: 'consultar_mora',
      argumentos_sin_pii: {},
      resultado_resumido: '1 en mora',
      creditos: [7],
    }
    rutas['/chat'] = () =>
      new Response(activo + sse('herramienta', herramienta) + sse('respuesta', { texto: 'Listo.' }))
    abrir()
    await escribir()
    await screen.findByText('Listo.')
    await userEvent.click(verDetras(1))
    const base = within(screen.getByRole('region', { name: TEXTOS.detras.base }))
    expect(base.getByText('1 en mora')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /^Sus? / })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['angosto', false],
    ['ancho', true],
  ])('antes de preguntar ya se ven los créditos, en %s', async (_, esAncha) => {
    ancha = esAncha
    rutas['/ficha'] = () => Response.json(contexto)
    abrir()
    // Sigue al h2 de la conversación, sin saltarse un nivel.
    const nombre = 'Sus 2 créditos'
    expect(await screen.findByRole('heading', { name: nombre, level: 3 })).toBeInTheDocument()
    expect(screen.getByText(andres.nombre)).toBeInTheDocument()
    expect(screen.getByText(TEXTOS.ficha.abrir)).toBeInTheDocument()
  })

  it.each([
    ['angosto', false],
    ['ancho', true],
  ])('una respuesta detenida no ofrece su detrás, en %s', async (_, esAncha) => {
    ancha = esAncha
    rutas['/ficha'] = () => Response.json(contexto)
    const flujo = flujoAbierto()
    rutas['/chat'] = () => flujo.respuesta
    abrir()
    await escribir('La detenida')
    await act(async () => flujo.enviar(activo))
    await userEvent.click(boton(TEXTOS.enVivo.detener))
    expect(screen.queryByRole('button', { name: new RegExp(TEXTOS.detras.ver) })).toBeNull()
    expect(screen.queryByText(TEXTOS.detras.viendo)).toBeNull()
    // El panel vuelve a como estaba: aquí, a los créditos.
    expect(buscarDetras()).toBeNull()
    expect(screen.getByRole('heading', { name: 'Sus 2 créditos' })).toBeInTheDocument()

    rutas['/chat'] = () => new Response(activo + sse('respuesta', { texto: 'Listo.' }))
    await escribir('La que sigue')
    await screen.findByText('Listo.')
    if (!esAncha) await userEvent.click(verDetras(2))
    expect(caja('contexto')).toHaveTextContent('0 de 6 preguntas')
    expect(screen.queryByRole('button', { name: `${TEXTOS.detras.ver} 1` })).toBeNull()
  })

  async function conversar(...textos: string[]) {
    for (const texto of textos) {
      rutas['/chat'] = () => new Response(activo + sse('respuesta', { texto }))
      await escribir(`Pregunta ${texto}`)
      await screen.findByText(texto)
    }
  }

  it.each([
    ['angosto', false],
    ['ancho', true],
  ])('otra conversación olvida la respuesta elegida, en %s', async (_, esAncha) => {
    ancha = esAncha
    abrir()
    await conversar('Uno.', 'Dos.')
    await userEvent.click(verDetras(1))
    await userEvent.click(boton(TEXTOS.enVivo.nueva))
    expect(buscarDetras()).toBeNull()
    await conversar('Tres.', 'Cuatro.')
    expect(buscarDetras()?.querySelector('h3 + p')?.textContent).toBe(
      esAncha ? 'Pregunta Cuatro.' : undefined,
    )
  })

  describe('el panel no se mueve si no le llegan pasos', () => {
    /** Todo queda 120 px por debajo del panel, menos lo que ya se desplazó. */
    async function panelLargo() {
      ancha = true
      abrir()
      const panel = screen.getByRole('complementary')
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        return new DOMRect(0, 0, 0, this === panel ? 500 : 620 - panel.scrollTop)
      })
      return panel
    }

    it('al detener una pregunta vuelve al comienzo de la anterior', async () => {
      const panel = await panelLargo()
      await conversar('Uno.')
      expect(panel.scrollTop).toBe(120)
      const flujo = flujoAbierto()
      rutas['/chat'] = () => flujo.respuesta
      await escribir('La detenida')
      expect(panel.scrollTop).toBe(0)
      await act(async () => flujo.enviar(activo))
      expect(panel.scrollTop).toBe(120)
      await userEvent.click(boton(TEXTOS.enVivo.detener))
      expect(buscarDetras()?.querySelector('h3 + p')?.textContent).toBe('Pregunta Uno.')
      expect(panel.scrollTop).toBe(0)
    })

    it('al aparecer y al cerrarse la solicitud queda donde estaba', async () => {
      const panel = await panelLargo()
      rutas['/chat'] = () => flujo.respuesta
      const flujo = flujoAbierto()
      await escribir()
      await act(async () => flujo.enviar(PEDIDO))
      panel.scrollTop = 40
      await act(async () => flujo.cerrar())
      await userEvent.click(await screen.findByRole('button', { name: textos.aviso }))
      expect(panel.scrollTop).toBe(40)
      await userEvent.click(await screen.findByRole('button', { name: textos.aprobar }))
      await userEvent.click(await screen.findByRole('button', { name: textos.cerrar }))
      expect(buscarAviso()).toBeNull()
      expect(panel.scrollTop).toBe(40)
    })
  })

  it.each([
    ['angosto', false],
    ['ancho', true],
  ])('enviar vuelve al final, y subir después no arrastra, en %s', async (_, esAncha) => {
    ancha = esAncha
    const deLaPagina = vigilarPagina()
    medirHilo()
    abrir()
    await conversar('Uno.')
    if (!esAncha) {
      await userEvent.click(verDetras(1))
      await userEvent.click(boton(TEXTOS.detras.cerrar))
    }
    desplazar(elHilo(), 300)

    const flujo = flujoAbierto()
    rutas['/chat'] = () => flujo.respuesta
    await escribir('La que sigue')
    expect(elHilo().scrollTop).toBe(HILO_AL_FINAL)

    desplazar(elHilo(), 300)
    await act(async () => {
      flujo.enviar(activo + sse('respuesta', { texto: 'Dos.' }))
      flujo.cerrar()
    })
    expect(await screen.findByText('Dos.')).toBeInTheDocument()
    expect(elHilo().scrollTop).toBe(300)
    expect(deLaPagina).not.toHaveBeenCalled()
  })

  it('el aviso de la demo empieza el hilo y lo que queda va encima del campo', async () => {
    rutas['/chat'] = () =>
      new Response(sse('respuesta', { texto: 'Listo.' }), {
        headers: { 'X-Restantes-Codigo': '39', 'X-Restantes-Conversacion': '9' },
      })
    abrir()
    expect(screen.getByText(TEXTOS.enVivo.etiquetaChat)).toBeInTheDocument()
    expect(elHilo()).toContainElement(screen.getByText(TEXTOS.enVivo.demo(andres.nombreCorto)))
    await escribir()
    const quedan = await screen.findByText(
      TEXTOS.enVivo.restantes({ codigo: 39, conversacion: 9 }),
    )
    expect(elHilo()).not.toContainElement(quedan)
    expect(quedan.compareDocumentPosition(screen.getByLabelText(TEXTOS.enVivo.etiqueta))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    // Reiniciar la conversación queda en el encabezado, siempre a la vista.
    expect(elHilo()).not.toContainElement(boton(TEXTOS.enVivo.nueva))
  })

  it('un aviso de error se trae a la vista, aunque llegue tarde', async () => {
    medirHilo()
    const flujo = flujoAbierto()
    rutas['/chat'] = () => flujo.respuesta
    abrir()
    await escribir()
    // Todavía cerca del final, pero sin llegar: el aviso quedaría debajo.
    desplazar(elHilo(), HILO_AL_FINAL - 40)
    await act(async () => flujo.cortar())
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(elHilo().scrollTop).toBe(HILO_AL_FINAL)
  })

  it('la hoja sigue en la respuesta elegida aunque llegue otra, y al cerrarla queda el aviso', async () => {
    abrir()
    await conversar('Uno.')
    const flujo = flujoAbierto()
    rutas['/chat'] = () => flujo.respuesta
    await escribir('La que sigue')
    await userEvent.click(verDetras(1))
    await act(async () => {
      flujo.enviar(activo + PEDIDO)
      flujo.cerrar()
    })
    expect(await screen.findByText('Lo pedí.')).toBeInTheDocument()
    const hoja = screen.getByRole('dialog', { name: TEXTOS.detras.panel })
    expect(within(hoja).getByText('Pregunta Uno.')).toBeInTheDocument()

    await userEvent.click(boton(TEXTOS.detras.cerrar))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(verDetras(1)).toHaveFocus()
    await userEvent.click(buscarAviso()!)
    expect(screen.getByRole('dialog', { name: textos.titulo })).toBeInTheDocument()
  })

  it('con la hoja abierta, lo que llega se anuncia dentro de ella y una sola vez', async () => {
    abrir()
    await conversar('Uno.')
    /** Lo de atrás queda inerte: solo se oye lo que cambia dentro de la hoja. */
    const anunciado = () =>
      within(screen.getByRole('dialog', { name: TEXTOS.detras.panel }))
        .getAllByRole('status')
        .map((zona) => zona.textContent)
        .filter(Boolean)
    await userEvent.click(verDetras(1))
    // La respuesta ya se había anunciado en el chat.
    expect(anunciado()).toEqual([])
    await userEvent.click(boton(TEXTOS.detras.cerrar))

    const flujo = flujoAbierto()
    rutas['/chat'] = () => flujo.respuesta
    await escribir('La que sigue')
    await userEvent.click(verDetras(1))
    expect(anunciado()).toEqual([])
    await act(async () => {
      flujo.enviar(activo + PEDIDO)
      flujo.cerrar()
    })
    await waitFor(() =>
      expect(anunciado()).toEqual([TEXTOS.anuncios.respondio('Lo pedí.'), textos.anuncio]),
    )

    // Al volver a abrirla no se repite.
    await userEvent.click(boton(TEXTOS.detras.cerrar))
    await userEvent.click(verDetras(1))
    expect(anunciado()).toEqual([])
  })

  it('detener una pregunta conserva el detrás que se había elegido', async () => {
    ancha = true
    abrir()
    await conversar('Uno.', 'Dos.')
    const flujo = flujoAbierto()
    rutas['/chat'] = () => flujo.respuesta
    await escribir('La detenida')
    await act(async () => flujo.enviar(activo))
    await userEvent.click(verDetras(1))
    await userEvent.click(boton(TEXTOS.enVivo.detener))
    expect(within(buscarDetras()!).getByText('Pregunta Uno.')).toBeInTheDocument()
  })

  it('la decisión del asesor llega también al detrás', async () => {
    ancha = true
    const pedir = {
      agente: 'cobranza',
      nombre: 'proponer_acuerdo',
      argumentos_sin_pii: {},
      resultado_resumido: 'Acuerdo 12 pendiente de aprobación',
    }
    rutas['/chat'] = () => new Response(activo + sse('herramienta', pedir) + PEDIDO)
    await abrirTarjeta()
    const base = () => screen.getByRole('region', { name: TEXTOS.detras.base })
    expect(base()).not.toHaveTextContent(TEXTOS.detras.decision.aprobado)
    await userEvent.click(await screen.findByRole('button', { name: textos.aprobar }))
    expect(await screen.findByText(TEXTOS.detras.decision.aprobado)).toBeInTheDocument()
    expect(base()).toHaveTextContent(TEXTOS.detras.decision.aprobado)
  })
})
