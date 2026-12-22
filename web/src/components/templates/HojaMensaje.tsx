import type { ReactNode } from 'react'

import estilos from './HojaMensaje.module.css'

/** Hoja sin conversación: cargando o con un error. */
export function HojaMensaje({ children }: { children: ReactNode }) {
  return <div className={estilos.hoja}>{children}</div>
}
