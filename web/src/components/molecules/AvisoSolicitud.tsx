import type { Ref } from 'react'

import { Retrato } from '../atoms/Retrato.tsx'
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
        <Retrato rol="asesor" />
        {texto}
      </button>
    </div>
  )
}
