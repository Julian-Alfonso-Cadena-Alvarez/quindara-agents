import type { ReactNode } from 'react'

import { RUTAS, type Pagina } from '../../api/rutas.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { Menu } from '../molecules/Menu.tsx'
import estilos from './PlantillaSitio.module.css'

/** Lo común a todas las páginas: barra con el menú y pie. */
export function PlantillaSitio({
  activa,
  children,
}: {
  activa: Pagina | null
  children: ReactNode
}) {
  return (
    <div className={estilos.sitio}>
      <div className={estilos.pantalla}>
        <header className={estilos.barra}>
          <div className={estilos.contenido}>
            <div className={estilos.identidad}>
              <p className={estilos.marca}>{TEXTOS.marca}</p>
              <p className={estilos.aclaracion}>{TEXTOS.aclaracion}</p>
            </div>
            <Menu activa={activa} />
          </div>
        </header>
        {children}
      </div>
      <footer className={estilos.pie}>
        <div className={estilos.contenido}>
          <p className={estilos.marca}>{TEXTOS.marca}</p>
          <p className={estilos.nota}>{TEXTOS.pie.aclaracion}</p>
          <a className={estilos.enlace} href={RUTAS.demo}>
            {TEXTOS.pie.demo}
          </a>
        </div>
      </footer>
    </div>
  )
}
