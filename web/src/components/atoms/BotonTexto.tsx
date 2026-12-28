import type { ReactNode } from 'react'

import estilos from './BotonTexto.module.css'

/** Una salida secundaria: se ve como un enlace, pero no lleva a otra página. */
export function BotonTexto({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className={estilos.boton} onClick={onClick}>
      {children}
    </button>
  )
}
