import { useEffect, useRef, type RefObject } from 'react'

/** Lo que puede faltar para considerar que la persona está al final. */
const TOLERANCIA_PX = 48

const faltaHasta = (elemento: HTMLElement) =>
  elemento.getBoundingClientRect().bottom - window.innerHeight

/**
 * Baja la página cuando llega algo nuevo. Si la persona subió a leer, no la mueve hasta que vuelva
 * al final o cambie `retomar`: la conversación empieza de nuevo o ella misma envía un mensaje.
 */
export function useSeguirFinal(
  cambio: unknown,
  activo: boolean,
  retomar: string | number,
): RefObject<HTMLDivElement | null> {
  const final = useRef<HTMLDivElement>(null)
  const siguiendo = useRef(true)

  useEffect(() => {
    let anterior = window.scrollY
    const alMover = () => {
      if (final.current === null) return
      if (faltaHasta(final.current) <= TOLERANCIA_PX) siguiendo.current = true
      else if (window.scrollY < anterior) siguiendo.current = false
      anterior = window.scrollY
    }
    window.addEventListener('scroll', alMover, { passive: true })
    return () => window.removeEventListener('scroll', alMover)
  }, [])

  // Va antes que el siguiente: así el mismo cambio que retoma ya baja la página.
  useEffect(() => {
    siguiendo.current = true
  }, [retomar])

  useEffect(() => {
    if (!activo || !siguiendo.current || final.current === null) return
    final.current.scrollIntoView?.({ block: 'nearest' })
    // Una respuesta más alta que la pantalla se sigue desde su comienzo, que es donde se escribe.
    const escrito = document.querySelector('[data-escribiendo]')
    if (escrito && escrito.getBoundingClientRect().top < 0) {
      escrito.scrollIntoView?.({ block: 'start' })
    }
  }, [cambio, activo])

  return final
}
