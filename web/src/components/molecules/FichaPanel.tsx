import type { ReactNode } from 'react'

import estilos from './FichaPanel.module.css'

export interface DatoFicha {
  nombre: string
  valor: string
}

interface Props {
  titulo: ReactNode
  detalle?: string
  datos: readonly DatoFicha[]
  children?: ReactNode
}

/** Un renglón del panel: una herramienta usada o una consulta a otro agente. */
export function FichaPanel({ titulo, detalle, datos, children }: Props) {
  return (
    <div className={estilos.ficha}>
      <h4 className={estilos.titulo}>{titulo}</h4>
      {detalle && <p className={estilos.detalle}>{detalle}</p>}
      <dl>
        {datos.map(({ nombre, valor }) => (
          <div key={nombre} className={estilos.dato}>
            <dt className={estilos.nombre}>{nombre}</dt>
            <dd>{valor}</dd>
          </div>
        ))}
      </dl>
      {children}
    </div>
  )
}
