import type { ReactNode } from 'react'

import estilos from './Aviso.module.css'

interface Props {
  titulo: string
  children: ReactNode
  /** Lo lee de inmediato un lector de pantalla. */
  urgente?: boolean
  accion?: ReactNode
}

export function Aviso({ titulo, children, urgente = false, accion }: Props) {
  return (
    <div className={estilos.aviso} role={urgente ? 'alert' : undefined}>
      <p className={estilos.titulo}>{titulo}</p>
      <p>{children}</p>
      {accion && <div className={estilos.accion}>{accion}</div>}
    </div>
  )
}
