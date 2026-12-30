import type { ReactNode } from 'react'

import type { Entrada } from '../atoms/entrada.ts'
import { Flecha } from '../atoms/Flecha.tsx'
import estilos from './PasoCentral.module.css'

interface Props {
  /** El camino ya pasó por aquí. */
  activa: boolean
  /** Continúa la línea de los agentes o las herramientas, y no sale de una caja. */
  continua?: boolean
  entrada?: Entrada
  /** Ocupa todo el ancho del diagrama. */
  amplio?: boolean
  children: ReactNode
}

/** Una caja en el centro del diagrama con la flecha que llega a ella. */
export function PasoCentral({ activa, continua, entrada, amplio = false, children }: Props) {
  return (
    <>
      <div className={estilos.flecha}>
        <Flecha hacia="abajo" activa={activa} continua={continua} entrada={entrada} />
      </div>
      <div className={amplio ? undefined : estilos.angosto}>{children}</div>
    </>
  )
}
