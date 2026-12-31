import type { ReactNode } from 'react'

import type { VarianteBoton } from './Boton.tsx'
import estilos from './Boton.module.css'

interface Props {
  href: string
  children: ReactNode
  variante?: VarianteBoton
}

/** Un enlace con aspecto de botón. */
export function EnlaceBoton({ href, children, variante = 'secundario' }: Props) {
  return (
    <a href={href} className={`${estilos.boton} ${estilos[variante]}`}>
      {children}
    </a>
  )
}
