import type { ReactNode, Ref } from 'react'

import { TEXTOS } from '../../contenido/textos.ts'
import { Relevo } from '../atoms/Relevo.tsx'
import estilos from './ColumnaDetras.module.css'

interface Props {
  /** De qué pregunta es lo que muestra: al cambiar, lo anterior sale y lo nuevo entra por partes. */
  clave: string | number
  /** Hay una solicitud por decidir arriba a la derecha: le deja libre su lugar. */
  conSolicitud: boolean
  ref?: Ref<HTMLElement>
  children: ReactNode
}

/** El panel al lado del chat. Recibe el foco de quien elige una respuesta con el teclado. */
export function ColumnaDetras({ clave, conSolicitud, ref, children }: Props) {
  return (
    <aside
      ref={ref}
      className={conSolicitud ? `${estilos.columna} ${estilos.conSolicitud}` : estilos.columna}
      aria-label={TEXTOS.detras.panel}
      tabIndex={-1}
    >
      <Relevo clave={clave} className={estilos.escala}>
        {children}
      </Relevo>
    </aside>
  )
}
