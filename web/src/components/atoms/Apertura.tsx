import { useState, type ReactNode } from 'react'

import estilos from './Apertura.module.css'

interface Props {
  /** Acaba de llegar. Cuenta al montarse; si después es falso, queda abierta de una vez. */
  anima: boolean
  children: ReactNode
}

/** Lo que llega se abre en altura y aparece, en vez de empujar de golpe lo que lo rodea. */
export function Apertura({ anima, children }: Props) {
  const [abriendo, setAbriendo] = useState(anima)
  if (abriendo && !anima) setAbriendo(false)
  return (
    <div
      className={abriendo && anima ? `${estilos.apertura} ${estilos.abre}` : estilos.apertura}
      onAnimationEnd={({ target, currentTarget }) => {
        if (target === currentTarget) setAbriendo(false)
      }}
    >
      <div className={estilos.contenido}>{children}</div>
    </div>
  )
}
