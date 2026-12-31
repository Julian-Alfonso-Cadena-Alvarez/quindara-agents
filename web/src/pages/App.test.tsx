import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import fotoAutor from '../../public/autor.jpg?inline'
import alDia from '../../public/recordings/estado-cuenta-al-dia.json'
import mora120 from '../../public/recordings/estado-cuenta-mora-120.json'
import mora45 from '../../public/recordings/estado-cuenta-mora-45.json'
import indice from '../../public/recordings/index.json'
import { navegar } from '../api/rutas.ts'
import { AUTOR } from '../contenido/autor.ts'
import { INICIO } from '../contenido/inicio.ts'
import { formatearDia, TEXTOS } from '../contenido/textos.ts'
import { App } from './App.tsx'

const repositorio = vi.hoisted(() => ({ URL_REPOSITORIO: null as string | null }))
vi.mock('../contenido/repositorio.ts', () => repositorio)

const publicadas = [alDia, mora45, mora120]
let archivos: Record<string, unknown>

// `App` descarga cada página al abrirla. En las pruebas la primera vez también se compila, y con el
// equipo ocupado eso solo ya pasa del segundo que esperan las consultas.
beforeAll(() => Promise.all([import('./Inicio.tsx'), import('./Demo.tsx'), import('./Lineamientos.tsx')]))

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

  it('al cambiar de página, la que sale no cambia de contenido', async () => {
    abrir('/demo?persona=2')
    const andres = await screen.findByRole('radio', { name: /Andrés/ })
    expect(andres).toBeChecked()

    // Sin esperas: se mira dentro de los 130 ms de la salida.
    fireEvent.click(menu().getByRole('link', { name: 'Inicio' }))
    expect(window.location.pathname).toBe('/')
    expect(menu().getByRole('link', { current: 'page' })).toHaveTextContent('Inicio')
    expect(andres).toBeInTheDocument()
    expect(andres).toBeChecked()
    expect(andres.closest('[inert]')).not.toBeNull()

    await titular(INICIO.portada.titular)
    expect(andres).not.toBeInTheDocument()
  })

  it('volver atrás a mitad de la salida deja la página que estaba, sin volver a montarla', async () => {
    abrir('/')
    const principal = await titular(INICIO.portada.titular)
    fireEvent.click(menu().getByRole('link', { name: 'Demo' }))
    act(() => navegar('/'))
    await new Promise((listo) => setTimeout(listo, 200))
    expect(principal).toBeInTheDocument()
    expect(principal.closest('[inert]')).toBeNull()
    expect(screen.getAllByRole('heading', { level: 1 })).toEqual([principal])
  })

  it('al salir de `/#clientes`, el inicio no sube ni mueve el foco', async () => {
    abrir('/#clientes')
    const principal = await titular(INICIO.portada.titular)
    const clientes = screen.getByRole('heading', { level: 2, name: 'Los tres clientes' })
    await waitFor(() => expect(clientes).toHaveFocus())
    vi.mocked(window.scrollTo).mockClear()

    // Sin esperas: se mira dentro de los 130 ms de la salida.
    fireEvent.click(enlace('Ver la conversación de Mariana'))
    expect(window.location.search).toBe('?persona=1')
    expect(principal).toBeInTheDocument()
    expect(window.scrollTo).not.toHaveBeenCalled()
    expect(principal).not.toHaveFocus()

    await titular(TEXTOS.titular)
  })

  it('al salir de los lineamientos, la sección y el índice conservan su marca', async () => {
    abrir('/lineamientos#pqrs/tiempo-de-respuesta')
    await titular(TEXTOS.lineamientos.titulo)
    const seccion = document.getElementById('pqrs/tiempo-de-respuesta')!
    const marcada = screen.getByRole('link', { current: 'location' })
    expect(seccion.className).toMatch(/actual/)

    fireEvent.click(menu().getByRole('link', { name: 'Demo' }))
    expect(seccion).toBeInTheDocument()
    expect(seccion.className).toMatch(/actual/)
    expect(marcada).toHaveAttribute('aria-current', 'location')

    await titular(TEXTOS.titular)
  })

  it('la raya del menú está bajo la página activa, y sin ella no hay raya', async () => {
    abrir('/')
    await titular(INICIO.portada.titular)
    const raya = () =>
      screen.getByRole('navigation', { name: TEXTOS.menu.titulo }).querySelector('span')
    expect(raya()).toHaveStyle({ transform: 'translateX(0%)' })
    await userEvent.click(menu().getByRole('link', { name: 'Lineamientos' }))
    expect(raya()).toHaveStyle({ transform: 'translateX(200%)' })
    act(() => navegar('/nada'))
    expect(raya()).toBeNull()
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
    expect(interceptado(enlace(INICIO.portada.clientes))).toBe(false)
    expect(window.location.pathname).toBe('/')
    expect(interceptado(demo)).toBe(true)
    await titular(TEXTOS.titular)
    expect(interceptado(await screen.findByRole('link', { name: /Archivo original/ }))).toBe(false)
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
  const API = 'http://api'
  const region = (name: string) => within(screen.getByRole('region', { name }))
  const tarjeta = (name: string) => within(screen.getByRole('article', { name }))
  const secciones = () =>
    screen.getAllByRole('heading', { level: 2 }).map((titulo) => titulo.textContent)
  /** Lo que se ve y se lee de una tarjeta: sin el relleno que solo reserva el espacio. */
  const visible = (articulo: HTMLElement) => {
    const copia = articulo.cloneNode(true) as HTMLElement
    copia.querySelectorAll('[aria-hidden="true"]').forEach((oculto) => oculto.remove())
    return copia.textContent
  }
  const CIFRA = /\$|\d+ días?/
  const EN_VIVO = 'En vivo, tú eres uno de ellos'
  const ORDEN = [
    'Qué vas a encontrar',
    'Con qué está construida',
    'Qué es Quindara',
    'Los tres clientes',
    EN_VIVO,
    'Cada cifra se puede comprobar',
    'El camino de una pregunta',
    'Quién atiende',
    'Resultados',
    'Seguridad',
  ]

  it('la portada trae su propia entrada, para que la página no le sume otra', async () => {
    abrir('/')
    const titulo = await titular(INICIO.portada.titular)
    expect(titulo.closest('[data-entrada-propia]')).not.toBeNull()
  })

  it('muestra las secciones en el orden del diseño', async () => {
    vi.stubEnv('VITE_API_URL', API)
    abrir('/')
    await titular('Esta demo muestra cómo construyo agentes de IA')
    expect(secciones()).toEqual(ORDEN)
    expect(region('Qué vas a encontrar').getByText(/chat en vivo/)).toBeInTheDocument()
    expect(region(EN_VIVO).getByRole('link', { name: 'Chatear en vivo' })).toHaveAttribute(
      'href',
      '/demo?modo=en-vivo',
    )
    const pedir = region(EN_VIVO).getByRole('link', { name: /^Pídemelo por LinkedIn/ })
    expect(pedir.closest('p')).toHaveTextContent('¿No tienes código? Pídemelo por LinkedIn')
    expect(pedir).toHaveAttribute('href', AUTOR.linkedin)
  })

  it('sin API no salen la sección en vivo, su línea en la lista ni enlaces al chat', async () => {
    vi.stubEnv('VITE_API_URL', '')
    abrir('/')
    await titular(INICIO.portada.titular)
    expect(secciones()).toEqual(ORDEN.filter((titulo) => titulo !== EN_VIVO))
    expect(region('Qué vas a encontrar').queryByText(/chat en vivo/)).toBeNull()
    expect(document.querySelector('a[href*="en-vivo"]')).toBeNull()
  })

  it('los títulos no se saltan ningún nivel', async () => {
    abrir('/')
    await screen.findAllByText(mora45.contexto.valor_vencido_total)
    const niveles = screen.getAllByRole('heading').map((h) => Number(h.tagName.slice(1)))
    expect(niveles.filter((nivel) => nivel === 1)).toHaveLength(1)
    niveles.forEach((nivel, i) => expect(nivel).toBeLessThanOrEqual((niveles[i - 1] ?? 0) + 1))
  })

  it('la portada dice quién la hizo', async () => {
    abrir('/')
    const portada = (await titular(INICIO.portada.titular)).closest('section')!
    expect(portada).toHaveTextContent('Julian Cadena')
    const foto = within(portada).getByRole('img', { name: 'Foto de Julian Cadena' })
    expect(foto).toHaveAttribute('src', '/autor.jpg')
    expect(foto).toHaveAttribute('width')
    expect(foto).toHaveAttribute('height')
    const perfil = within(portada).getByRole('link', { name: /Ver mi perfil en LinkedIn/ })
    expect(perfil).toHaveAttribute('href', AUTOR.linkedin)
    expect(perfil).toHaveAttribute('target', '_blank')
    expect(perfil).toHaveAttribute('rel', 'noopener')
    expect(document.querySelector('a[href^="mailto:"], a[href^="tel:"]')).toBeNull()
  })

  it('la foto es liviana y sin metadatos', () => {
    expect(AUTOR.foto).toBe('/autor.jpg')
    const [tipo, datos] = fotoAutor.split(',')
    expect(tipo).toBe('data:image/jpeg;base64')
    const bytes = atob(datos)
    expect(bytes.length).toBeLessThan(40 * 1024)
    expect(bytes).not.toContain('Exif')
  })

  it('"Conocer a los clientes" baja a su sección, y atrás regresa arriba', async () => {
    const mostrada = vi.fn()
    Element.prototype.scrollIntoView = mostrada
    abrir('/')
    const principal = await titular(INICIO.portada.titular)
    expect(enlace('Conocer a los clientes')).toHaveAttribute('href', '#clientes')
    act(() => {
      window.history.pushState(null, '', '/#clientes')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    const clientes = screen.getByRole('heading', { level: 2, name: 'Los tres clientes' })
    expect(clientes.id).toBe('clientes')
    expect(mostrada.mock.contexts).toEqual([clientes])
    expect(clientes).toHaveFocus()

    act(() => window.history.back())
    await waitFor(() => expect(principal).toHaveFocus())
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 0)
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('las cifras de cada tarjeta salen de su grabación', async () => {
    const [credito, otro] = alDia.contexto.creditos
    archivos[alDia.id] = {
      ...alDia,
      contexto: {
        ...alDia.contexto,
        saldo_total: '$ 12.345.678',
        creditos: [{ ...credito, cuotas_pagadas: 11, cuotas_por_vencer: 13 }, otro],
      },
    }
    archivos[mora45.id] = { ...mora45, contexto: { ...mora45.contexto, dias_mora: 46 } }
    abrir('/')
    await screen.findByText('$ 12.345.678')
    const mariana = screen.getByRole('article', { name: alDia.personaje })
    expect(mariana).toHaveTextContent(
      'Tiene dos créditos, sin cuotas vencidas. Debe $ 12.345.678 en total.',
    )
    expect(mariana).toHaveTextContent('24 cuotas: 11 pagadas y 13 por vencer')
    expect(mariana).not.toHaveTextContent('acuerdo de pago')
    expect(await tarjeta(mora45.personaje).findByText('46 días de mora')).toBeInTheDocument()
    expect(screen.getByRole('article', { name: mora45.personaje })).toHaveTextContent(
      `Tiene un crédito con ${mora45.contexto.valor_vencido_total} vencidos. Todavía puede pedir un acuerdo de pago.`,
    )
    expect(screen.getByRole('article', { name: mora120.personaje })).toHaveTextContent(
      'Ya no puede pedir un acuerdo de pago.',
    )
  })

  it('cada tarjeta enlaza su conversación, y las dos negativas su pregunta', async () => {
    abrir('/')
    await titular(INICIO.portada.titular)
    const enlaces = (name: string) =>
      tarjeta(name)
        .getAllByRole('link')
        .map((a) => [a.textContent, a.getAttribute('href')])
    expect(enlaces(alDia.personaje)).toEqual([
      ['Qué responde si pregunta por la deuda de su hermano.', '/demo?persona=1&pregunta=5'],
      ['Ver la conversación de Mariana', '/demo?persona=1'],
    ])
    expect(enlaces(mora45.personaje)).toEqual([
      ['Qué responde si pide un descuento.', '/demo?persona=2&pregunta=4'],
      ['Ver la conversación de Andrés Felipe', '/demo?persona=2'],
    ])
    expect(enlaces(mora120.personaje)).toEqual([
      ['Ver la conversación de Jorge Iván', '/demo?persona=3'],
    ])
  })

  it('si falla una grabación, las otras tarjetas salen completas', async () => {
    delete archivos[mora120.id]
    abrir('/')
    expect(
      await screen.findByText('No se pudieron cargar sus cifras', { exact: false }),
    ).toBe(tarjeta(mora120.personaje).getByText(/No se pudieron cargar/))
    expect(visible(screen.getByRole('article', { name: mora120.personaje }))).not.toMatch(CIFRA)
    expect(await tarjeta(alDia.personaje).findByText(alDia.contexto.saldo_total)).toBeVisible()
    expect(
      await tarjeta(mora45.personaje).findAllByText(mora45.contexto.valor_vencido_total),
    ).not.toHaveLength(0)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('mientras cargan, cada tarjeta lo dice y no muestra cifras', async () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}))
    abrir('/')
    await titular(INICIO.portada.titular)
    for (const { personaje } of publicadas) {
      expect(tarjeta(personaje).getByText(INICIO.clientes.cargando)).toBeInTheDocument()
    }
    expect(screen.getAllByRole('article').map(visible).join(' ')).not.toMatch(CIFRA)
    expect(screen.getByText(INICIO.ejemplo.cargando)).toBeInTheDocument()
  })

  it('la cifra del ejemplo es la misma en la respuesta y en la ficha', async () => {
    abrir('/')
    await screen.findByText(INICIO.ejemplo.ficha)
    const comprobar = region('Cada cifra se puede comprobar')
    const ficha = comprobar.getByText(INICIO.ejemplo.ficha).parentElement!
    const credito = mora45.contexto.creditos[0]
    expect(ficha).toHaveTextContent(credito.valor_vencido)
    expect(ficha).toHaveTextContent(formatearDia(credito.vencida_desde))
    expect(ficha).toHaveTextContent(credito.saldo)
    expect(comprobar.getAllByText(credito.valor_vencido)).toHaveLength(2)
    expect(comprobar.getAllByText(formatearDia(credito.vencida_desde))).toHaveLength(2)
    expect(comprobar.getByRole('link', { name: 'Leer los lineamientos' })).toHaveAttribute(
      'href',
      '/lineamientos',
    )
    expect(comprobar.getByRole('link', { name: 'Ver la conversación completa' })).toHaveAttribute(
      'href',
      '/demo?persona=2',
    )
  })

  it('los días de mora del ejemplo salen de su grabación; sin ellos no se dicen', async () => {
    archivos[mora45.id] = { ...mora45, contexto: { ...mora45.contexto, dias_mora: 46 } }
    const { unmount } = abrir('/')
    expect(
      await screen.findByText('Conversación grabada con Andrés Felipe, 46 días de mora'),
    ).toBeInTheDocument()
    unmount()
    archivos[mora45.id] = { ...mora45, contexto: undefined }
    abrir('/')
    expect(await screen.findByText(/^Conversación grabada con/)).toHaveTextContent(
      /^Conversación grabada con Andrés Felipe$/,
    )
  })

  it('si no carga el ejemplo lo dice y conserva los enlaces', async () => {
    delete archivos[mora45.id]
    abrir('/')
    expect(await screen.findByText(INICIO.ejemplo.sinCargar)).toBeInTheDocument()
    expect(enlace('Ver la conversación completa')).toBeInTheDocument()
    expect(enlace('Leer los lineamientos')).toBeInTheDocument()
  })

  it('dice qué agentes funcionan hoy', async () => {
    abrir('/')
    await titular(INICIO.portada.titular)
    const seccion = region(INICIO.agentes.titulo)
    const fila = (nombre: string) =>
      seccion.getByRole('heading', { level: 3, name: nombre }).closest('li')
    for (const nombre of ['Orquestador', 'Estado de cuenta', 'Atención al cliente', 'Cobranza']) {
      expect(fila(nombre)).toHaveTextContent('Disponible')
    }
    expect(fila('Talento Humano')).toHaveTextContent('En construcción')
  })

  it('el camino incluye el contexto entre el filtro y el orquestador', async () => {
    abrir('/')
    await titular(INICIO.portada.titular)
    const pasos = region('El camino de una pregunta').getAllByRole('heading', { level: 3 })
    expect(pasos.map((paso) => paso.textContent)).toEqual([
      'Pregunta',
      'Filtro de entrada',
      'Contexto',
      'Orquestador',
      'Agente elegido',
      'Filtro de salida',
      'Respuesta',
    ])
  })

  it('sin índice lo dice una vez y permite reintentar', async () => {
    delete archivos.index
    abrir('/')
    expect(await screen.findByRole('alert')).toHaveTextContent(TEXTOS.grabacion.errorIndice)
    expect(screen.getAllByText(INICIO.clientes.sinCifras)).toHaveLength(3)
    archivos.index = indice
    await userEvent.click(screen.getByRole('button', { name: TEXTOS.grabacion.reintentar }))
    expect(await screen.findByText(alDia.contexto.saldo_total)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('sin grabaciones no promete ninguna', async () => {
    archivos.index = []
    abrir('/')
    expect(await screen.findByText(TEXTOS.grabacion.vaciaTitulo)).toBeInTheDocument()
    expect(screen.queryAllByRole('article')).toEqual([])
    expect(screen.queryByRole('link', { name: /Ver la conversación/ })).toBeNull()
    expect(screen.queryByText(INICIO.ejemplo.sinCargar)).toBeNull()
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
