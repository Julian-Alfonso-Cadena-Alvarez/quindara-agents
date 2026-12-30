import { useLayoutEffect, useRef } from 'react'

/**
 * Lo que se abre o se cierra más arriba no mueve lo que la persona acaba de tocar. Se llama con ese
 * elemento justo antes de cambiar `clave`.
 */
export function useSinSalto(clave: unknown): (elemento: Element | null) => void {
  const tocado = useRef<{ elemento: Element; alto: number } | null>(null)
  useLayoutEffect(() => {
    if (tocado.current === null) return
    const { elemento, alto } = tocado.current
    tocado.current = null
    const movido = elemento.getBoundingClientRect().top - alto
    if (movido !== 0) window.scrollBy(0, movido)
  }, [clave])
  return (elemento) => {
    tocado.current = elemento && { elemento, alto: elemento.getBoundingClientRect().top }
  }
}
