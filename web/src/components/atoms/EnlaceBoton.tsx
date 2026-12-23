import type { ReactNode } from 'react'

import estilos from './Boton.module.css'

interface Props {
  href: string
  children: ReactNode
  variante?: 'principal' | 'secundario'
}

/** Un enlace con aspecto de botón. */
export function EnlaceBoton({ href, children, variante = 'secundario' }: Props) {
  return (
    <a
      href={href}
      className={variante === 'principal' ? `${estilos.boton} ${estilos.principal}` : estilos.boton}
    >
      {children}
    </a>
  )
}
