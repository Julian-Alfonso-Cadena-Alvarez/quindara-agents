import { useId } from 'react'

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
}

/** Selector de personaje y de tipo de conversación. */
export function GrupoOpciones<T extends string | number>({
  titulo,
  opciones,
  elegida,
  onElegir,
}: Props<T>) {
  const grupo = useId()
  return (
    <fieldset>
      <legend className={estilos.titulo}>{titulo}</legend>
      <div className={estilos.opciones}>
        {opciones.map(({ valor, ...textos }) => (
          <OpcionRadio
            key={valor}
            grupo={grupo}
            {...textos}
            elegida={valor === elegida}
            onElegir={() => onElegir(valor)}
          />
        ))}
      </div>
    </fieldset>
  )
}
