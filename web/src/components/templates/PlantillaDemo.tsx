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
    <div className={estilos.pagina}>
      {cabecera}
      <main className={estilos.principal}>
        <div className={estilos.opciones}>{opciones}</div>
        {aviso}
        <div className={estilos.hoja}>{children}</div>
      </main>
    </div>
  )
}
