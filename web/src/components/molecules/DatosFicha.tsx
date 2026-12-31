import type { ReactNode } from 'react'

import estilos from './DatosFicha.module.css'

/** Nombre a la izquierda y valor a la derecha, uno por fila. */
export function DatosFicha({ datos }: { datos: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl>
      {datos.map(([nombre, valor]) => (
        <div key={nombre} className={estilos.dato}>
          <dt className={estilos.nombre}>{nombre}</dt>
          <dd className={estilos.valor}>{valor}</dd>
        </div>
      ))}
    </dl>
  )
}
