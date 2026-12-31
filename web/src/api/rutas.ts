import { useState, useSyncExternalStore } from 'react'

export const RUTAS = { inicio: '/', demo: '/demo', lineamientos: '/lineamientos' } as const
export type Pagina = keyof typeof RUTAS

/** Página de una ruta; la barra final no cambia nada. `null` si no existe. */
export function paginaDe(ruta: string): Pagina | null {
  const limpia = ruta.replace(/\/+$/, '') || '/'
  const paginas = Object.keys(RUTAS) as Pagina[]
  return paginas.find((pagina) => RUTAS[pagina] === limpia) ?? null
}

/** Enlace a la conversación de una persona y, si se quiere, a una de sus preguntas. */
export function enlaceDemo(persona: number, pregunta?: number): string {
  const enlace = `${RUTAS.demo}?persona=${persona}`
  return pregunta === undefined ? enlace : `${enlace}&pregunta=${pregunta}`
}

const EN_VIVO = 'en-vivo'

/** Enlace al chat en vivo y, si se quiere, con una persona. */
export function enlaceEnVivo(persona?: number): string {
  const de = persona === undefined ? '' : `persona=${persona}&`
  return `${RUTAS.demo}?${de}modo=${EN_VIVO}`
}

export const pideEnVivo = (parametros: URLSearchParams) => parametros.get('modo') === EN_VIVO

/** `id` de una sección en la página: la misma ancla puede estar en dos documentos. */
export const idSeccion = (documento: string, ancla: string) => `${documento}/${ancla}`

export function enlaceSeccion(documento: string, ancla: string): string {
  return `${RUTAS.lineamientos}#${idSeccion(documento, ancla)}`
}

/** Un parámetro que debe ser un entero positivo; `null` si falta o no lo es. */
export function enteroDe(parametros: URLSearchParams, nombre: string): number | null {
  const valor = parametros.get(nombre) ?? ''
  return /^[1-9]\d{0,5}$/.test(valor) ? Number(valor) : null
}

const oyentes = new Set<() => void>()
let navegaciones = 0

/** La dirección ya cambió al menos una vez sin recargar. */
export const huboNavegacion = () => navegaciones > 0

function avisar(): void {
  navegaciones += 1
  for (const oyente of [...oyentes]) oyente()
}

export function navegar(destino: string): void {
  if (destino === leer()) window.history.replaceState(null, '', destino)
  else window.history.pushState(null, '', destino)
  avisar()
}

/** Cambia la dirección sin agregar un paso al historial: atrás sigue llevando a la página anterior. */
export function reemplazar(destino: string): void {
  window.history.replaceState(null, '', destino)
  avisar()
}

/**
 * Los enlaces son `<a>` normales. Un clic simple hacia otra página de este sitio cambia la dirección
 * sin recargar; con Ctrl, el botón central o hacia un archivo, decide el navegador.
 */
export function interceptarEnlaces(): () => void {
  const alPulsar = (evento: MouseEvent) => {
    if (evento.defaultPrevented || evento.button !== 0) return
    if (evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return
    const enlace = evento.target instanceof Element ? evento.target.closest('a') : null
    if (enlace === null || enlace.target !== '' || enlace.hasAttribute('download')) return
    const { origin, pathname, search, hash } = new URL(enlace.href)
    if (origin !== window.location.origin || hash !== '' || paginaDe(pathname) === null) return
    evento.preventDefault()
    navegar(pathname + search)
  }
  document.addEventListener('click', alPulsar)
  return () => document.removeEventListener('click', alPulsar)
}

function suscribir(oyente: () => void): () => void {
  if (oyentes.size === 0) window.addEventListener('popstate', avisar)
  oyentes.add(oyente)
  return () => {
    oyentes.delete(oyente)
    if (oyentes.size === 0) window.removeEventListener('popstate', avisar)
  }
}

const leer = () => window.location.pathname + window.location.search

/**
 * Lo que va después de `#` en la dirección de `pagina`; vacío si no hay nada. Al irse a otra conserva
 * lo último: la que sale todavía está a la vista y no debe reaccionar a la dirección nueva.
 */
export function useAncla(pagina: Pagina): string {
  /** `null` si la dirección ya es de otra página. */
  const actual = useSyncExternalStore(suscribir, () =>
    paginaDe(window.location.pathname) === pagina ? window.location.hash.slice(1) : null,
  )
  const [ultima, setUltima] = useState(actual ?? '')
  if (actual !== null && actual !== ultima) setUltima(actual)
  return actual ?? ultima
}

export function useRuta(): { pagina: Pagina | null; parametros: URLSearchParams } {
  const { pathname, searchParams } = new URL(
    useSyncExternalStore(suscribir, leer),
    window.location.origin,
  )
  return { pagina: paginaDe(pathname), parametros: searchParams }
}
