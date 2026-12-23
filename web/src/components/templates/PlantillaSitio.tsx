import type { ReactNode } from 'react'

import type { Pagina } from '../../api/rutas.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { Menu } from '../molecules/Menu.tsx'
import estilos from './PlantillaSitio.module.css'

/** Lo común a todas las páginas: ancho, márgenes y menú. */
export function PlantillaSitio({
  activa,
  children,
}: {
  activa: Pagina | null
  children: ReactNode
}) {
  return (
    <div className={estilos.pagina}>
      <header className={estilos.barra}>
        <div className={estilos.identidad}>
          <p className={estilos.marca}>{TEXTOS.marca}</p>
          <p className={estilos.aclaracion}>{TEXTOS.aclaracion}</p>
        </div>
        <Menu activa={activa} />
      </header>
      {children}
    </div>
  )
}
