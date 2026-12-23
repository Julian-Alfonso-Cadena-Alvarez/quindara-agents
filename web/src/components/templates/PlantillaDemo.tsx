import type { ReactNode } from 'react'

import estilos from './PlantillaDemo.module.css'

interface Props {
  cabecera: ReactNode
  opciones: ReactNode
  aviso?: ReactNode
  /** La hoja: conversación, carga o estado vacío. */
  children: ReactNode
}

export function PlantillaDemo({ cabecera, opciones, aviso, children }: Props) {
  return (
    <main className={estilos.principal}>
      {cabecera}
      <div className={estilos.opciones}>{opciones}</div>
      {aviso}
      <div className={estilos.hoja}>{children}</div>
    </main>
  )
}
