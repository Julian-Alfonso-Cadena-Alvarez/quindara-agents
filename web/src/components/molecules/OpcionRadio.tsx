import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './OpcionRadio.module.css'

interface Props {
  grupo: string
  titulo: string
  /** Completa el nombre para lectores de pantalla. */
  completo?: string
  elegida: boolean
  onElegir: () => void
  variante: 'fichas' | 'segmentos'
}

/**
 * Opción de un grupo de radios nativo: las flechas del teclado funcionan solas. El círculo no se ve,
 * pero cubre toda la opción y sigue ahí para el teclado y el lector de pantalla.
 */
export function OpcionRadio({ grupo, titulo, completo, elegida, onElegir, variante }: Props) {
  const clase = estilos[variante === 'fichas' ? 'ficha' : 'segmento']
  return (
    <label className={elegida ? `${clase} ${estilos.elegida}` : clase}>
      <input
        className={estilos.radio}
        type="radio"
        name={grupo}
        checked={elegida}
        onChange={onElegir}
      />
      <span>{titulo}</span> {completo && <SoloLector>{completo}</SoloLector>}
    </label>
  )
}
