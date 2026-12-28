import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PERSONAJES } from '../contenido/personajes.ts'
import { TEXTOS } from '../contenido/textos.ts'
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

beforeEach(() => {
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
    matches: consulta.includes('motion'),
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
