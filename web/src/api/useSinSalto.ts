import { useLayoutEffect, useRef, type RefObject } from 'react'

/**
 * Lo que se abre o se cierra más arriba no mueve lo que la persona acaba de tocar. Se llama con ese
 * elemento justo antes de cambiar `clave`. Mueve `marco` si lo hay; si no, la página.
 */
export function useSinSalto(
  clave: unknown,
  marco?: RefObject<HTMLElement | null>,
): (elemento: Element | null) => void {
  const tocado = useRef<{ elemento: Element; alto: number } | null>(null)
  useLayoutEffect(() => {
    if (tocado.current === null) return
    const { elemento, alto } = tocado.current
    tocado.current = null
    const movido = elemento.getBoundingClientRect().top - alto
    if (movido !== 0) (marco?.current ?? window).scrollBy(0, movido)
  }, [clave, marco])
  return (elemento) => {
    tocado.current = elemento && { elemento, alto: elemento.getBoundingClientRect().top }
  }
}
