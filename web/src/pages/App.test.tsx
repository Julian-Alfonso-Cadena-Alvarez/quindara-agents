import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import alDia from '../../public/recordings/estado-cuenta-al-dia.json'
import mora120 from '../../public/recordings/estado-cuenta-mora-120.json'
import mora45 from '../../public/recordings/estado-cuenta-mora-45.json'
import indice from '../../public/recordings/index.json'
import { INICIO } from '../contenido/inicio.ts'
import { formatearDia, TEXTOS } from '../contenido/textos.ts'
import { App } from './App.tsx'

const repositorio = vi.hoisted(() => ({ URL_REPOSITORIO: null as string | null }))
vi.mock('../contenido/repositorio.ts', () => repositorio)

const publicadas = [alDia, mora45, mora120]
let archivos: Record<string, unknown>

beforeEach(() => {
  repositorio.URL_REPOSITORIO = null
  archivos = { index: indice }
  for (const grabacion of publicadas) archivos[grabacion.id] = grabacion
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('fetch', async (url: string) => {
    const archivo = archivos[url.replace(/^\/recordings\/|\.json$/g, '')]
    return archivo ? Response.json(archivo) : new Response('', { status: 404 })
  })
})

function abrir(direccion: string) {
  window.history.replaceState(null, '', direccion)
  return render(<App />)
}
const menu = () => within(screen.getByRole('navigation', { name: TEXTOS.menu.titulo }))
const titular = (name: string) => screen.findByRole('heading', { level: 1, name })
const enlace = (name: string | RegExp) => screen.getByRole('link', { name })

describe('activación del chat en vivo', () => {
  const pedidas: string[] = []
  beforeEach(() => {
    pedidas.length = 0
    const original = fetch
    vi.stubGlobal('fetch', async (url: string) => {
      pedidas.push(url)
      return url.endsWith('/health') ? Response.json({ modo_en_vivo: 'on' }) : original(url)
    })
    return () => vi.unstubAllEnvs()
  })

  it('despierta la API al abrir el inicio, sin pasar por la demo', async () => {
    vi.stubEnv('VITE_API_URL', 'http://api')
    abrir('/')
    await titular(INICIO.portada.titular)
    await waitFor(() => expect(pedidas).toContain('http://api/health'))
  })

  it('no pide nada si la página no tiene API', async () => {
    vi.stubEnv('VITE_API_URL', '')
    abrir('/')
    await titular(INICIO.portada.titular)
    expect(pedidas.filter((url) => url.endsWith('/health'))).toEqual([])
  })
})

describe('navegación', () => {
  it('cambia de página sin recargar, con título, foco y vuelta atrás', async () => {
    abrir('/')
    await titular(INICIO.portada.titular)
    await waitFor(() => expect(document.title).toBe(INICIO.pagina))
    expect(menu().getByRole('link', { current: 'page' })).toHaveTextContent('Inicio')

    await userEvent.click(menu().getByRole('link', { name: 'Demo' }))
    const demo = await titular(TEXTOS.titular)
    expect(window.location.pathname).toBe('/demo')
    await waitFor(() => expect(demo).toHaveFocus())
    expect(document.title).toBe(TEXTOS.tituloDemo)
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 0)
    expect(menu().getByRole('link', { current: 'page' })).toHaveTextContent('Demo')

    act(() => window.history.back())
    expect(await titular(INICIO.portada.titular)).toBeInTheDocument()
    await waitFor(() => expect(document.title).toBe(INICIO.pagina))
  })

  it('/demo/ es la demo y una ruta desconocida lleva al inicio', async () => {
    abrir('/demo/')
    expect(await titular(TEXTOS.titular)).toBeInTheDocument()
    act(() => {
      window.history.pushState(null, '', '/nada')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(await titular(TEXTOS.noExiste.titulo)).toBeInTheDocument()
    expect(menu().queryByRole('link', { current: 'page' })).toBeNull()
    await userEvent.click(enlace(TEXTOS.noExiste.volver))
    expect(await titular(INICIO.portada.titular)).toBeInTheDocument()
  })

  it('un enlace a una sección la muestra, la resalta y el índice la marca', async () => {
    const mostrada = vi.fn()
    Element.prototype.scrollIntoView = mostrada
    abrir('/lineamientos#pqrs/tiempo-de-respuesta')
    await titular(TEXTOS.lineamientos.titulo)
    const [requisitos, pqrs] = screen
      .getAllByRole('heading', { level: 3, name: 'Tiempo de respuesta' })
      .map((h) => h.parentElement!)
    expect([requisitos.id, pqrs.id]).toEqual([
      'requisitos/tiempo-de-respuesta',
      'pqrs/tiempo-de-respuesta',
    ])
    await waitFor(() => expect(mostrada.mock.contexts).toContain(pqrs))
    expect(pqrs.className).toMatch(/actual/)
    expect(requisitos.className).not.toMatch(/actual/)
    expect(within(pqrs).getByRole('heading')).toHaveFocus()
    expect(screen.getByRole('link', { current: 'location' })).toHaveAttribute(
      'href',
      '#pqrs/tiempo-de-respuesta',
    )
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('de los lineamientos, atrás regresa a la misma persona', async () => {
    abrir('/demo?persona=2')
    await userEvent.click(menu().getByRole('link', { name: 'Lineamientos' }))
    await titular(TEXTOS.lineamientos.titulo)
    act(() => window.history.back())
    await titular(TEXTOS.titular)
    expect(window.location.search).toBe('?persona=2')
    expect(await screen.findByRole('radio', { name: /Andrés/ })).toBeChecked()
  })

  it('deja al navegador los clics con Ctrl, los del botón central y los archivos', async () => {
    abrir('/')
    await titular(INICIO.portada.titular)
    // jsdom no navega: aquí solo importa si el clic se interceptó.
    const interceptado = (elemento: HTMLElement, opciones = {}) => {
      const clic = createEvent.click(elemento, opciones)
      fireEvent(elemento, clic)
      return clic.defaultPrevented
    }
    const demo = menu().getByRole('link', { name: 'Demo' })
    expect(interceptado(demo, { ctrlKey: true })).toBe(false)
    expect(interceptado(demo, { button: 1 })).toBe(false)
    const [archivo] = await screen.findAllByRole('link', { name: /Archivo original/ })
    expect(interceptado(archivo)).toBe(false)
    expect(window.location.pathname).toBe('/')
    expect(interceptado(demo)).toBe(true)
    await titular(TEXTOS.titular)
  })
})

describe('pie del sitio', () => {
  it.each([
    ['/', INICIO.portada.titular],
    ['/demo', TEXTOS.titular],
    ['/lineamientos', TEXTOS.lineamientos.titulo],
  ])('en %s dice que es una demo y la enlaza', async (direccion, principal) => {
    abrir(direccion)
    await titular(principal)
    const pie = screen.getByRole('contentinfo')
    expect(pie).toHaveTextContent('Quindara')
    expect(pie).toHaveTextContent(
      'Esto es una demo: la empresa, las personas y sus datos son inventados.',
    )
    expect(within(pie).getByRole('link', { name: 'Ver la demo' })).toHaveAttribute('href', '/demo')
  })
})

describe('inicio', () => {
  it('muestra las secciones en el orden del diseño', async () => {
    abrir('/')
    await titular(INICIO.portada.titular)
    const { problema, recorrido, agentes, comprobar, seguridad, resultados, tecnologias } = INICIO
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(
      [problema, recorrido, agentes, comprobar, seguridad, resultados, tecnologias].map(
        ({ titulo }) => titulo,
      ),
    )
  })

  it('dice qué agentes funcionan hoy', async () => {
    abrir('/')
    await titular(INICIO.portada.titular)
    const seccion = within(screen.getByRole('region', { name: INICIO.agentes.titulo }))
    const estado = (nombre: string) =>
      seccion.getByRole('heading', { level: 3, name: nombre }).parentElement
    for (const nombre of ['Orquestador', 'Estado de cuenta', 'Atención al cliente', 'Cobranza']) {
      expect(estado(nombre)).toHaveTextContent('Disponible')
    }
    expect(estado('Talento Humano')).toHaveTextContent('En construcción')
  })

  it('toma la fecha del índice y el modelo de cada archivo', async () => {
    archivos.index = [
      { ...indice[0], fecha_grabacion: '2026-03-04T10:00:00-05:00' },
      ...indice.slice(1),
    ]
    archivos[alDia.id] = { ...alDia, modelo: 'otro-modelo' }
    delete archivos[mora120.id]
    abrir('/')
    const de = async (nombre: string) =>
      (await screen.findByRole('heading', { level: 4, name: nombre })).parentElement!
    const mariana = await de(alDia.personaje)
    await waitFor(() => expect(mariana).toHaveTextContent('otro-modelo'))
    expect(mariana).toHaveTextContent('Grabada el 4 de marzo de 2026')
    expect(within(mariana).getByRole('link', { name: /Archivo original/ })).toHaveAttribute(
      'href',
      `/recordings/${alDia.id}.json`,
    )
    expect(within(mariana).getByRole('link', { name: /Ver la conversación/ })).toHaveAttribute(
      'href',
      '/demo?persona=1',
    )
    // Un archivo que no carga se dice, y no tapa a los demás.
    await waitFor(async () =>
      expect(await de(mora120.personaje)).toHaveTextContent(INICIO.comprobar.sinModelo),
    )
  })

  it('la cifra del ejemplo es la misma en la respuesta y en la ficha', async () => {
    abrir('/')
    const ficha = (await screen.findByText(INICIO.ejemplo.ficha)).parentElement!
    expect(ficha).toHaveTextContent(mora45.contexto.valor_vencido_total)
    const desde = mora45.contexto.creditos.find((c) => c.vencida_desde)!.vencida_desde!
    expect(ficha).toHaveTextContent(formatearDia(desde))
    expect(screen.getAllByText(mora45.contexto.valor_vencido_total)).toHaveLength(2)
  })

  it('enlaza las dos negativas, y siguen siendo esas preguntas y sin datos de clientes', async () => {
    abrir('/')
    await titular(INICIO.portada.titular)
    expect(enlace(/pide un descuento/)).toHaveAttribute('href', '/demo?persona=2&pregunta=4')
    expect(enlace(/su hermano/)).toHaveAttribute('href', '/demo?persona=1&pregunta=5')
    const [descuento, hermano] = [mora45.turnos[3], alDia.turnos[4]]
    expect(descuento.mensaje_usuario).toMatch(/descuento/)
    expect(hermano.mensaje_usuario).toMatch(/hermano/)
    for (const { eventos } of [descuento, hermano]) {
      const usadas = eventos.map(({ datos }) => ('nombre' in datos ? datos.nombre : null))
      for (const nombre of usadas) expect([null, 'buscar_politicas']).toContain(nombre)
    }
  })

  it('sin índice lo dice y permite reintentar', async () => {
    delete archivos.index
    abrir('/')
    expect(await screen.findByRole('alert')).toHaveTextContent(TEXTOS.grabacion.errorIndice)
    archivos.index = indice
    await userEvent.click(screen.getByRole('button', { name: TEXTOS.grabacion.reintentar }))
    expect(await screen.findByRole('heading', { name: alDia.personaje })).toBeInTheDocument()
  })

  it('"Ver el código" solo aparece con una dirección', async () => {
    const { unmount } = abrir('/')
    await titular(INICIO.portada.titular)
    expect(screen.queryByRole('link', { name: INICIO.portada.codigo })).toBeNull()
    unmount()
    repositorio.URL_REPOSITORIO = 'https://ejemplo.test/codigo'
    abrir('/')
    await titular(INICIO.portada.titular)
    expect(enlace(INICIO.portada.codigo)).toHaveAttribute('href', 'https://ejemplo.test/codigo')
  })
})
