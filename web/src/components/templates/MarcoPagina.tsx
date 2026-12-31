import type { ReactNode } from 'react'

import type { Pagina } from '../../api/rutas.ts'
import estilos from './MarcoPagina.module.css'

/** Ancho y márgenes de cada página. Va con ella, para que la que sale conserve los suyos. */
export function MarcoPagina({ pagina, children }: { pagina: Pagina | null; children: ReactNode }) {
  // El inicio tiene franjas a todo el ancho y pone sus propios márgenes.
  return <div className={pagina === 'inicio' ? undefined : estilos.pagina}>{children}</div>
}
