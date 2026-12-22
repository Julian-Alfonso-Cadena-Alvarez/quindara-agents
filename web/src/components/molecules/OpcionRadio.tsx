import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './OpcionRadio.module.css'

interface Props {
  grupo: string
  titulo: string
  /** Completa el nombre para lectores de pantalla. */
  completo?: string
  elegida: boolean
  onElegir: () => void
}

/** Opción de un grupo de radios nativo: las flechas del teclado funcionan solas. */
export function OpcionRadio({ grupo, titulo, completo, elegida, onElegir }: Props) {
  return (
    <label className={estilos.opcion}>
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
