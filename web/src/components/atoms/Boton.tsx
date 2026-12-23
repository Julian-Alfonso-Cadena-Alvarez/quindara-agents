import type { ReactNode } from 'react'

import estilos from './Boton.module.css'

interface Props {
  children: ReactNode
  onClick?: () => void
  tipo?: 'button' | 'submit'
  variante?: 'principal' | 'secundario'
  /** Sigue recibiendo el foco: deshabilitarlo de verdad lo haría perder al usar el teclado. */
  inactivo?: boolean
}

export function Boton({
  children,
  onClick,
  tipo = 'button',
  variante = 'secundario',
  inactivo = false,
}: Props) {
  return (
    <button
      type={tipo}
      className={variante === 'principal' ? `${estilos.boton} ${estilos.principal}` : estilos.boton}
      aria-disabled={inactivo || undefined}
      onClick={(evento) => {
        if (inactivo) evento.preventDefault()
        else onClick?.()
      }}
    >
      {children}
    </button>
  )
}
