import type { ReactNode } from 'react'

import estilos from './PlantillaLineamientos.module.css'

interface Props {
  titulo: string
  aviso: string
  origen: string
  indice: ReactNode
  /** Los documentos. */
  children: ReactNode
}

/** Una hoja con el índice a la izquierda y los documentos a la derecha. */
export function PlantillaLineamientos({ titulo, aviso, origen, indice, children }: Props) {
  return (
    <main className={estilos.hoja}>
      <header className={estilos.encabezado}>
        <h1 className={estilos.titulo} tabIndex={-1}>
          {titulo}
        </h1>
        <p className={estilos.aviso}>{aviso}</p>
        <p className={estilos.origen}>{origen}</p>
      </header>
      <div className={estilos.cuerpo}>
        <div>{indice}</div>
        <div className={estilos.documentos}>{children}</div>
      </div>
    </main>
  )
}
