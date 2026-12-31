import type { Ref } from 'react'

import { Avatar } from '../atoms/Avatar.tsx'
import estilos from './AvisoSolicitud.module.css'

interface Props {
  texto: string
  onAbrir: () => void
  ref?: Ref<HTMLButtonElement>
}

/** Entra animado y cada pocos segundos se mueve, hasta que se abre. */
export function AvisoSolicitud({ texto, onAbrir, ref }: Props) {
  return (
    <div className={estilos.entrada}>
      <button ref={ref} type="button" className={estilos.aviso} onClick={onAbrir}>
        <Avatar quien="asesor" />
        {texto}
      </button>
    </div>
  )
}
