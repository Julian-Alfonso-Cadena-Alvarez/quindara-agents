import type { ReactNode } from 'react'

import estilos from './EstadoVacio.module.css'

export function EstadoVacio({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className={estilos.vacio}>
      <h2 className={estilos.titulo}>{titulo}</h2>
      <p className={estilos.texto}>{children}</p>
    </div>
  )
}
