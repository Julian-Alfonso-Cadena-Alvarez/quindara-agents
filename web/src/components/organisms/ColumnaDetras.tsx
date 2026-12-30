import type { ReactNode, Ref } from 'react'

import { TEXTOS } from '../../contenido/textos.ts'
import estilos from './ColumnaDetras.module.css'

interface Props {
  /** Hay una solicitud por decidir arriba a la derecha: le deja libre su lugar. */
  conSolicitud: boolean
  ref?: Ref<HTMLElement>
  children: ReactNode
}

/** El panel al lado del chat. Recibe el foco de quien elige una respuesta con el teclado. */
export function ColumnaDetras({ conSolicitud, ref, children }: Props) {
  return (
    <aside
      ref={ref}
      className={conSolicitud ? `${estilos.columna} ${estilos.conSolicitud}` : estilos.columna}
      aria-label={TEXTOS.detras.panel}
      tabIndex={-1}
    >
      {children}
    </aside>
  )
}
