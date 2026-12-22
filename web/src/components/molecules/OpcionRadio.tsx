import estilos from './OpcionRadio.module.css'

interface Props {
  grupo: string
  titulo: string
  detalle?: string
  nota?: string
  elegida: boolean
  onElegir: () => void
}

/** Opción de un grupo de radios nativo: las flechas del teclado funcionan solas. */
export function OpcionRadio({ grupo, titulo, detalle, nota, elegida, onElegir }: Props) {
  return (
    <label className={estilos.opcion}>
      <input
        className={estilos.radio}
        type="radio"
        name={grupo}
        checked={elegida}
        onChange={onElegir}
      />
      <span className={estilos.texto}>
        <span className={estilos.titulo}>{titulo}</span>
        {detalle && <span className={estilos.detalle}>{detalle}</span>}
        {nota && <span className={estilos.detalle}>{nota}</span>}
      </span>
    </label>
  )
}
