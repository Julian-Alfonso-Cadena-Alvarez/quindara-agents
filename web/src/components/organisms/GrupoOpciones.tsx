import { useId, useLayoutEffect, useRef } from 'react'

import { OpcionRadio } from '../molecules/OpcionRadio.tsx'
import estilos from './GrupoOpciones.module.css'

export interface Opcion<T extends string | number> {
  valor: T
  titulo: string
  /** Completa el nombre para lectores de pantalla. */
  completo?: string
}

interface Props<T extends string | number> {
  titulo: string
  opciones: readonly Opcion<T>[]
  elegida: T
  onElegir: (valor: T) => void
  /** `segmentos`: dos opciones excluyentes sobre un mismo control. */
  variante?: 'fichas' | 'segmentos'
}

/** Selector de personaje y de tipo de conversación. */
export function GrupoOpciones<T extends string | number>({
  titulo,
  opciones,
  elegida,
  onElegir,
  variante = 'fichas',
}: Props<T>) {
  const grupo = useId()
  const fila = useRef<HTMLDivElement>(null)
  // En angosto las fichas no caben: se corre solo su fila, porque `scrollIntoView` movería la página.
  useLayoutEffect(() => {
    const caja = fila.current!
    const traer = () => {
      const marcada = caja.querySelector('input:checked')?.parentElement
      if (!marcada) return
      const borde = parseFloat(getComputedStyle(caja).paddingLeft) || 0
      const { left, right } = caja.getBoundingClientRect()
      const ficha = marcada.getBoundingClientRect()
      if (ficha.left < left + borde) caja.scrollLeft -= left + borde - ficha.left
      else if (ficha.right > right - borde) caja.scrollLeft += ficha.right - right + borde
    }
    traer()
    // Las medidas cambian al llegar la fuente o al girar el teléfono.
    if (!window.ResizeObserver) return
    const observador = new ResizeObserver(traer)
    for (const elemento of [caja, ...caja.children]) observador.observe(elemento)
    return () => observador.disconnect()
  }, [elegida, opciones.length])
  const enSegunda = variante === 'segmentos' && elegida === opciones[1]?.valor
  return (
    <fieldset>
      <legend className={variante === 'fichas' ? estilos.titulo : estilos.oculto}>{titulo}</legend>
      <div ref={fila} className={enSegunda ? `${estilos.segmentos} ${estilos.enSegunda}` : estilos[variante]}>
        {opciones.map(({ valor, ...textos }) => (
          <OpcionRadio
            key={valor}
            grupo={grupo}
            variante={variante}
            {...textos}
            elegida={valor === elegida}
            onElegir={() => onElegir(valor)}
          />
        ))}
      </div>
    </fieldset>
  )
}
