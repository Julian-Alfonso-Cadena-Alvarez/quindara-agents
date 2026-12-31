import type { Ref } from 'react'

import { TEXTOS } from '../../contenido/textos.ts'
import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './VerDetras.module.css'

interface Props {
  /** La pregunta: distingue cada botón de los demás. */
  numero: number
  /** Es el que está a la vista. */
  abierto: boolean
  /** Se abre en un diálogo. Si no, se ve a un lado. */
  enHoja: boolean
  onAbrir: () => void
  ref?: Ref<HTMLButtonElement>
}

const textos = TEXTOS.detras

/** Abre el detrás de una respuesta. Si se ve a un lado, el de la que está abierta solo lo dice. */
export function VerDetras({ numero, abierto, enHoja, onAbrir, ref }: Props) {
  if (abierto && !enHoja) return <p className={estilos.viendo}>{textos.viendo}</p>
  return (
    <button
      ref={ref}
      type="button"
      className={estilos.boton}
      aria-haspopup={enHoja ? 'dialog' : undefined}
      onClick={({ currentTarget }) => {
        // Safari no enfoca el botón que se toca, y ahí vuelve el foco al cerrar la hoja.
        currentTarget.focus({ preventScroll: true })
        onAbrir()
      }}
    >
      <span className={estilos.texto}>{textos.ver}</span> <SoloLector>{numero}</SoloLector>
    </button>
  )
}
