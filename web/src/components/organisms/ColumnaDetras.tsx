import { useLayoutEffect, useRef, type ReactNode, type Ref } from 'react'

import { TEXTOS } from '../../contenido/textos.ts'
import { Relevo } from '../atoms/Relevo.tsx'
import estilos from './ColumnaDetras.module.css'

interface Props {
  /** De qué pregunta es lo que muestra: al cambiar, lo anterior sale y lo nuevo entra por partes. */
  clave: string | number
  /** Se montó lo de otra pregunta. */
  alEntrar?: (nuevo: HTMLElement | null) => void
  /** Hay una solicitud por decidir arriba a la derecha: le deja libre su lugar. */
  conSolicitud: boolean
  ref?: Ref<HTMLElement>
  children: ReactNode
}

/** El panel al lado del chat. Recibe el foco de quien elige una respuesta con el teclado. */
export function ColumnaDetras({ clave, alEntrar, conSolicitud, ref, children }: Props) {
  /** La columna, mientras tenga el foco dentro. Se anota al llegar: al irse lo enfocado ya es tarde. */
  const conFoco = useRef<HTMLElement>(null)
  // Lo que sale ya no lo puede tener, y sin esto pasaría al comienzo de la página.
  useLayoutEffect(() => conFoco.current?.focus({ preventScroll: true }), [clave])
  return (
    <aside
      ref={ref}
      onFocus={({ currentTarget }) => {
        conFoco.current = currentTarget
      }}
      onBlur={() => {
        conFoco.current = null
      }}
      className={conSolicitud ? `${estilos.columna} ${estilos.conSolicitud}` : estilos.columna}
      aria-label={TEXTOS.detras.panel}
      tabIndex={-1}
    >
      <Relevo ref={alEntrar} clave={clave} className={estilos.escala}>
        {children}
      </Relevo>
    </aside>
  )
}
