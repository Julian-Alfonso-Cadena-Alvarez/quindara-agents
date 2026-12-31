import type { ReactNode } from 'react'

import estilos from './Boton.module.css'

export type VarianteBoton = 'principal' | 'secundario' | 'llamado' | 'banda'

interface Props {
  children: ReactNode
  onClick?: () => void
  tipo?: 'button' | 'submit'
  variante?: VarianteBoton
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
      className={`${estilos.boton} ${estilos[variante]}`}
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
