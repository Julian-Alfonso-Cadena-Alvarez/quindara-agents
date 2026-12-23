import { useEffect } from 'react'

import { huboNavegacion } from './rutas.ts'

/**
 * Pone el título del documento. Al llegar desde otra página del sitio sube al comienzo y lleva el
 * foco al `h1`, que es lo que haría una carga normal.
 */
export function usePagina(titulo: string): void {
  useEffect(() => {
    document.title = titulo
    if (!huboNavegacion()) return
    window.scrollTo?.(0, 0)
    document.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true })
  }, [titulo])
}
