/** El panel que desplaza a un elemento por dentro; `null` si solo lo hace la página. */
function panelDe(elemento: Element): HTMLElement | null {
  for (let caja = elemento.parentElement; caja; caja = caja.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(caja).overflowY)) return caja
  }
  return null
}

/** El aire que el panel deja junto a sus bordes. */
const aireDe = (panel: HTMLElement) => parseFloat(getComputedStyle(panel).scrollPaddingTop) || 0

/**
 * Trae algo a la vista con el menor movimiento, dentro de su panel. Hace lo de `scrollIntoView` con
 * `nearest`, que además movería la página.
 */
export function traerALaVista(elemento: Element): void {
  const panel = panelDe(elemento)
  if (panel === null) return
  const aire = aireDe(panel)
  const caja = panel.getBoundingClientRect()
  const { top, bottom } = elemento.getBoundingClientRect()
  const arriba = top - aire - caja.top
  const abajo = bottom + aire - caja.bottom
  // Lo que no cabe se alinea por el borde que está más cerca.
  if (arriba > 0 && abajo > 0) panel.scrollTop += Math.min(arriba, abajo)
  else if (arriba < 0 && abajo < 0) panel.scrollTop += Math.max(arriba, abajo)
}

/**
 * Lo mismo con algo que se está abriendo: hasta terminar no hay adónde bajar. Si donde aparece no
 * está a la vista, la persona está leyendo otra parte y no la mueve. Devuelve cómo dejar de hacerlo.
 */
export function traerMientrasSeAbre(elemento: Element, ms: number): () => void {
  const panel = panelDe(elemento)
  if (panel === null) return () => {}
  const { top } = elemento.getBoundingClientRect()
  const caja = panel.getBoundingClientRect()
  if (top < caja.top || top > caja.bottom + aireDe(panel)) return () => {}
  const hasta = performance.now() + ms
  let cuadro = 0
  const seguir = () => {
    traerALaVista(elemento)
    if (performance.now() < hasta) cuadro = requestAnimationFrame(seguir)
  }
  seguir()
  return () => cancelAnimationFrame(cuadro)
}

/** Lleva la página a una sección, a donde va a quedar: al llegar, la página todavía puede estar subiendo. */
export function mostrarSeccion(seccion: Element): void {
  seccion.scrollIntoView?.()
  let porSubir = 0
  for (let caja = seccion.parentElement; caja; caja = caja.parentElement) {
    const { transform } = getComputedStyle(caja)
    if (transform && transform !== 'none') porSubir += new DOMMatrixReadOnly(transform).m42
  }
  if (porSubir === 0) return
  // Cerca del final de la página ya quedó más abajo: ahí no sobra nada.
  const margen = parseFloat(getComputedStyle(seccion).scrollMarginTop) || 0
  const sobra = margen - (seccion.getBoundingClientRect().top - porSubir)
  if (sobra > 0) window.scrollBy({ top: -sobra, behavior: 'instant' })
}
