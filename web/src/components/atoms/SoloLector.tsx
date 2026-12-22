import type { ReactNode } from 'react'

import estilos from './SoloLector.module.css'

/** Texto solo para lectores de pantalla: se lee cada vez que cambia. */
export function SoloLector({ children }: { children: ReactNode }) {
  return (
    <span className={estilos.oculto} role="status">
      {children}
    </span>
  )
}
