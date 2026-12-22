import type { ReactNode } from 'react'

import estilos from './SoloLector.module.css'

interface Props {
  children: ReactNode
  /** Lo lee solo cada vez que cambia; sin esto, se lee al llegar a él. */
  anuncia?: boolean
}

/** Texto que solo existe para lectores de pantalla. */
export function SoloLector({ children, anuncia = false }: Props) {
  return (
    <span className={estilos.oculto} role={anuncia ? 'status' : undefined}>
      {children}
    </span>
  )
}
