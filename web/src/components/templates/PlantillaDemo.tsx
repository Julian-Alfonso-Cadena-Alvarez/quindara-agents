import type { ReactNode } from 'react'

import estilos from './PlantillaDemo.module.css'

interface Props {
  cabecera: ReactNode
  opciones: ReactNode
  aviso?: ReactNode
  /** Conversación, carga o estado vacío: ocupa el alto que queda. */
  children: ReactNode
}

export function PlantillaDemo({ cabecera, opciones, aviso, children }: Props) {
  return (
    <main className={estilos.principal}>
      {cabecera}
      <div className={estilos.opciones}>{opciones}</div>
      {aviso}
      {children}
    </main>
  )
}
