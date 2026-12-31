import type { ReactNode } from 'react'

import estilos from './PlantillaDemo.module.css'

interface Props {
  cabecera: ReactNode
  personas: ReactNode
  /** Tipo de conversación; falta si solo hay grabaciones. */
  modo?: ReactNode
  aviso?: ReactNode
  /** Conversación, carga o estado vacío: ocupa el alto que queda. */
  children: ReactNode
}

export function PlantillaDemo({ cabecera, personas, modo, aviso, children }: Props) {
  return (
    <main className={estilos.principal}>
      {cabecera}
      <div className={estilos.opciones}>
        <div className={estilos.personas}>{personas}</div>
        {modo}
      </div>
      {aviso}
      {children}
    </main>
  )
}
