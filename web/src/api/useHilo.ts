import { useEffect, useRef, type RefObject } from 'react'

import { idPregunta } from './turnos.ts'

/** Lo que puede faltar para considerar que la persona está al final. */
const TOLERANCIA_PX = 48
/** Cuánto acompaña cada cambio: lo que llega puede seguir creciendo. */
const SEGUIR_MS = 900
/** Parte de lo que falta que recorre en cada cuadro. */
const TRAMO = 0.3
/** Aire sobre un mensaje que se ve desde su comienzo. */
const AIRE_PX = 16

const finalDe = (hilo: HTMLElement) => hilo.scrollHeight - hilo.clientHeight

/** A qué altura del hilo empieza algo que está dentro. */
const alturaDe = (hilo: HTMLElement, dentro: Element) =>
  hilo.scrollTop + dentro.getBoundingClientRect().top - hilo.getBoundingClientRect().top

/** El final, o el comienzo del último mensaje si no cabe: una respuesta larga se lee desde ahí. */
function destinoDe(hilo: HTMLElement): number {
  const ultimo = [...hilo.querySelectorAll('[data-mensaje]')].at(-1)
  const final = finalDe(hilo)
  return ultimo ? Math.min(final, alturaDe(hilo, ultimo) - AIRE_PX) : final
}

interface Opciones {
  /** Con cada valor nuevo, el hilo baja. */
  cambio: unknown
  /** Puede llegar algo más. Si no, nada lo mueve. */
  activo: boolean
  /** Al cambiar vuelve al final: la conversación empieza de nuevo o la persona envía un mensaje. */
  retomar: string | number
  /** Se acerca por cuadros en vez de saltar. */
  suave: boolean
  /** Se llevó al final de una vez: baja aunque ya terminó y aunque la persona hubiera subido. */
  saltada: boolean
  /** Deja arriba esta pregunta en vez de bajar. */
  abrirEn?: number
}

/**
 * Desplaza el chat por dentro, nunca la página: por eso no usa `scrollIntoView`, que mueve las dos
 * cosas. Si la persona subió a leer, no la mueve hasta que vuelva al final o cambie `retomar`.
 */
export function useHilo({
  cambio,
  activo,
  retomar,
  suave,
  saltada,
  abrirEn,
}: Opciones): RefObject<HTMLDivElement | null> {
  const hilo = useRef<HTMLDivElement>(null)
  const siguiendo = useRef(true)
  /** Dónde quedó tras el último movimiento, propio o de la persona: menos que esto es subir. */
  const altura = useRef(0)
  const cuadro = useRef(0)
  const abierto = useRef(false)

  useEffect(() => {
    const elemento = hilo.current
    if (elemento === null) return
    const alMover = () => {
      const falta = finalDe(elemento) - elemento.scrollTop
      // Si algo se encoge, el navegador lo sube hasta el final nuevo: no fue la persona.
      const subio = elemento.scrollTop < altura.current && falta > 1
      altura.current = elemento.scrollTop
      if (subio) cancelAnimationFrame(cuadro.current)
      if (falta <= TOLERANCIA_PX) siguiendo.current = true
      else if (subio) siguiendo.current = false
    }
    elemento.addEventListener('scroll', alMover, { passive: true })
    return () => {
      elemento.removeEventListener('scroll', alMover)
      cancelAnimationFrame(cuadro.current)
    }
  }, [])

  // Va antes que el siguiente: así el mismo cambio que retoma ya baja el hilo.
  useEffect(() => {
    siguiendo.current = true
  }, [retomar, saltada])

  useEffect(() => {
    const elemento = hilo.current
    if (elemento === null) return
    // Lo que ya estaba al abrir se ve de una vez: no hay de dónde venir.
    const deUnaVez = !suave || !abierto.current
    abierto.current = true
    if (abrirEn !== undefined || !(activo || saltada) || !siguiendo.current) return

    /** Solo hacia abajo: quien ya va más adelante en una respuesta larga no regresa. */
    const bajar = (parte: number) => {
      const falta = (saltada ? finalDe(elemento) : destinoDe(elemento)) - elemento.scrollTop
      if (falta <= 0) return
      elemento.scrollTop += Math.min(falta, Math.max(1, falta * parte))
      altura.current = elemento.scrollTop
    }
    cancelAnimationFrame(cuadro.current)
    if (deUnaVez) {
      bajar(1)
      return
    }
    const hasta = performance.now() + SEGUIR_MS
    const avanzar = (ahora: number) => {
      const termina = ahora >= hasta
      bajar(termina ? 1 : TRAMO)
      if (!termina) cuadro.current = requestAnimationFrame(avanzar)
    }
    cuadro.current = requestAnimationFrame(avanzar)
  }, [cambio, activo, suave, saltada, abrirEn])

  useEffect(() => {
    const elemento = hilo.current
    if (elemento === null || abrirEn === undefined) return
    const pregunta = elemento.querySelector(`#${idPregunta(abrirEn)}`)
    if (pregunta) elemento.scrollTop = alturaDe(elemento, pregunta)
  }, [abrirEn])

  return hilo
}
