import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import fixture from '../api/__fixtures__/prueba-dos-turnos.json'
import { PERSONAJES } from '../contenido/personajes.ts'
import { TEXTOS } from '../contenido/textos.ts'
import { flujoAbierto, sse } from '../pruebas/flujo.ts'

const API = 'http://localhost:8000'
const [mariana, andres] = PERSONAJES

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

/** `Demo` decide el modo en vivo al importarse, como en la compilación. */
async function abrir({ apiUrl = '', menosMovimiento = false } = {}) {
  vi.stubEnv('VITE_API_URL', apiUrl)
  vi.stubGlobal('matchMedia', () => ({ matches: menosMovimiento }))
  vi.resetModules()
  const { Demo } = await import('./Demo.tsx')
  return render(<Demo />)
}

const boton = (name: string) => screen.getByRole('button', { name })
const progreso = (vistos: number) => TEXTOS.controles.progreso(vistos, 8)

beforeEach(() => {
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
    expect(screen.getAllByText(TEXTOS.personajes.sinGrabacion)).toHaveLength(3)
    expect(screen.queryByRole('group', { name: TEXTOS.controles.titulo })).toBeNull()
  })

  it('empieza sola y se puede llevar al final', async () => {
    await abrir()
    expect(await screen.findByText('Pregunta uno')).toBeInTheDocument()
    expect(boton('Pausar')).toBeInTheDocument()
    await userEvent.click(boton('Ir al final'))

    const panel = screen.getByRole('region', { name: TEXTOS.conversacion.herramientas(1) })
    expect(within(panel).getByText('herramienta_x')).toBeInTheDocument()
    expect(within(panel).getByText('limite: 3')).toBeInTheDocument()
    expect(within(panel).getByText('3 filas')).toBeInTheDocument()
    expect(within(panel).getByText('agente a le preguntó a agente b')).toBeInTheDocument()
    expect(screen.getByText('Respuesta uno')).toBeInTheDocument()
    expect(screen.getByText('Pregunta dos')).toBeInTheDocument()
    expect(screen.getByText(/1 de enero de 2026/)).toBeInTheDocument()
    expect(screen.getByText('modelo-falso')).toBeInTheDocument()
    expect(screen.getByText(progreso(8))).toBeInTheDocument()
    expect(screen.getByText(TEXTOS.anuncios.terminado)).toHaveAttribute('role', 'status')
  })

  it('pausa, sigue, cambia de velocidad y reinicia', async () => {
    vi.useFakeTimers()
    await abrir()
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(screen.getByText(progreso(2))).toBeInTheDocument()

    act(() => boton('Pausar').click())
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(screen.getByText(progreso(2))).toBeInTheDocument()
    expect(screen.getByText(TEXTOS.conversacion.sinHerramientasAun)).toBeInTheDocument()

    const velocidad = screen.getByLabelText<HTMLSelectElement>('Velocidad')
    vi.useRealTimers()
    await userEvent.selectOptions(velocidad, '4×')
    expect(velocidad).toHaveValue('4')

    await userEvent.click(boton('Reproducir'))
    expect(await screen.findByText(progreso(3))).toBeInTheDocument()
    await userEvent.click(boton('Reiniciar'))
    expect(screen.getByText(progreso(2))).toBeInTheDocument()
  })

  it('con movimiento reducido se muestra completa', async () => {
    await abrir({ menosMovimiento: true })
    expect(await screen.findByText(progreso(8))).toBeInTheDocument()
  })

  it('al cambiar a un personaje sin grabación lo dice y quita la conversación', async () => {
    await abrir()
    await screen.findByText('Pregunta uno')
    await userEvent.click(screen.getByRole('radio', { name: new RegExp(andres.nombre) }))
    expect(
      screen.getByText(TEXTOS.grabacion.personaTitulo(andres.nombreCorto)),
    ).toBeInTheDocument()
    expect(screen.queryByText('Pregunta uno')).toBeNull()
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
    expect(await screen.findByText(TEXTOS.grabacion.certificado)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: TEXTOS.enVivo.descargar })).toBeNull()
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
})

describe('Demo en vivo', () => {
  async function abrirEnVivo() {
    await abrir({ apiUrl: API })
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
    expect(pedidos[0].signal?.aborted).toBe(true)
    await userEvent.type(screen.getByLabelText(TEXTOS.enVivo.etiqueta), 'Buenas{Enter}')
    const [uno, dos] = pedidos.map(({ body }) => JSON.parse(String(body)))
    expect([uno.persona_id, dos.persona_id]).toEqual([1, 2])
    expect(dos.session_id).not.toBe(uno.session_id)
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
})
