import { useEffect, useRef, type RefObject } from 'react'

import { terminado, type Turno } from './turnos.ts'

/**
 * Desplaza un panel por dentro, nunca la página. Si cambia la pregunta, al comienzo; si a la misma
 * le llegan pasos y se puede seguir (`sigue`), hasta el último. Nada más lo mueve.
 */
export function useAcompanar(turno: Turno | null, sigue: boolean): RefObject<HTMLElement | null> {
  const panel = useRef<HTMLElement>(null)
  const visto = useRef({ numero: turno?.numero, pasos: 0 })

  useEffect(() => {
    const antes = visto.current
    visto.current = { numero: turno?.numero, pasos: turno?.eventos.length ?? 0 }
    if (!panel.current) return
    if (turno?.numero !== antes.numero) {
      panel.current.scrollTop = 0
      return
    }
    if (!turno || !sigue || turno.eventos.length <= antes.pasos) return
    // Lo inerte está saliendo, por ejemplo la pregunta anterior: no se sigue.
    const llegados = [
      ...panel.current.querySelectorAll(
        terminado(turno)
          ? '[data-paso="contexto-siguiente"]'
          : '[data-paso="agente"], ol [data-paso^="accion-"]',
      ),
    ].filter((paso) => !paso.closest('[inert]'))
    const llegado = llegados[llegados.length - 1]
    if (!llegado) return
    const falta =
      llegado.getBoundingClientRect().bottom - panel.current.getBoundingClientRect().bottom
    if (falta > 0) panel.current.scrollTop += falta
  }, [turno, sigue])

  return panel
}
