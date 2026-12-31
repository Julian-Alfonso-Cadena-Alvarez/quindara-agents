import type { ReactNode } from 'react'

import type { Pagina } from '../../api/rutas.ts'
import estilos from './MarcoPagina.module.css'

/** Ancho y márgenes de cada página. Va con ella, para que la que sale conserve los suyos. */
export function MarcoPagina({ pagina, children }: { pagina: Pagina | null; children: ReactNode }) {
  // El inicio tiene franjas a todo el ancho y pone sus propios márgenes.
  if (pagina === 'inicio') return <div>{children}</div>
  if (pagina !== 'demo') return <div className={estilos.pagina}>{children}</div>
  // La marca la busca `PlantillaSitio`: el alto depende de lo que se ve, que puede estar saliendo.
  return (
    <div className={`${estilos.pagina} ${estilos.demo}`} data-alto-de-ventana>
      {children}
    </div>
  )
}
