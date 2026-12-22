import { useLayoutEffect, useRef, type CSSProperties } from 'react'

import estilos from './PulsosRecorrido.module.css'

export interface Pulso {
  /** Cambia con cada evento: un pulso nuevo es otro elemento y empieza de cero. */
  id: string
  /** Claves de las cajas que une. */
  de: string
  a: string
  tramo: number
  tramos: number
  /** Va por el lado hasta una herramienta y vuelve con el resultado. */
  vuelve?: boolean
}

/** Une dos cajas por la línea central; si va a una herramienta, dobla a la altura de ella. */
function trazarCamino(de: DOMRect, a: DOMRect, marco: DOMRect, dobla: boolean) {
  const centro = marco.left + marco.width / 2
  const altura = dobla ? a.top + a.height / 2 : a.top
  const puntos = [
    [centro, de.bottom],
    [centro, altura],
  ]
  if (dobla) puntos.push([a.right < centro ? a.right : a.left, altura])
  const bajada = altura - de.bottom
  const total = bajada + Math.abs(centro - puntos[puntos.length - 1][0])
  return {
    camino: `path("M${puntos.map(([x, y]) => `${x - marco.left} ${y - marco.top}`).join('L')}")`,
    codo: `${total > 0 ? (bajada / total) * 100 : 0}%`,
  }
}

/**
 * Puntos que viajan por las líneas cuando ocurre un evento. Solo existen los del último lote:
 * si llega otro antes de que terminen, se quitan y lo anterior queda en su estado final.
 */
export function PulsosRecorrido({ pulsos }: { pulsos: readonly Pulso[] }) {
  const capa = useRef<HTMLDivElement>(null)
  const ids = pulsos.map(({ id }) => id).join()

  // Se mide una vez por lote, antes de pintar.
  useLayoutEffect(() => {
    const diagrama = capa.current?.parentElement
    if (!capa.current || !diagrama) return
    const marco = diagrama.getBoundingClientRect()
    const caja = (clave = '') =>
      diagrama.querySelector(`[data-paso="${clave}"]`)?.getBoundingClientRect()
    for (const punto of capa.current.querySelectorAll('span')) {
      const de = caja(punto.dataset.de)
      const a = caja(punto.dataset.a)
      if (!de || !a) continue
      const { camino, codo } = trazarCamino(de, a, marco, 'vuelve' in punto.dataset)
      punto.style.setProperty('offset-path', camino)
      punto.style.setProperty('--codo', codo)
    }
  }, [ids])

  return (
    <div ref={capa} aria-hidden="true">
      {pulsos.map(({ id, de, a, tramo, tramos, vuelve }) => (
        <span
          key={id}
          className={vuelve ? `${estilos.pulso} ${estilos.vuelve}` : estilos.pulso}
          style={{ '--tramo': tramo, '--tramos-pulso': tramos } as CSSProperties}
          data-de={de}
          data-a={a}
          data-vuelve={vuelve || undefined}
        />
      ))}
    </div>
  )
}
