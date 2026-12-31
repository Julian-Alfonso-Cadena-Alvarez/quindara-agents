import type { ReactNode } from 'react'

import { SALIDA_MS } from '../../api/ritmo.ts'
import { useSalida } from '../../api/useSalida.ts'
import estilos from './Pliegue.module.css'

interface Props {
  id: string
  abierto: boolean
  children: ReactNode
}

/**
 * Abre y cierra en altura. Cerrado no monta lo de dentro; mientras se cierra lo conserva a la vista,
 * pero inerte: ni se lee ni recibe el foco.
 */
export function Pliegue({ id, abierto, children }: Props) {
  const montado = useSalida(abierto, SALIDA_MS.pliegue)
  return (
    <div
      id={id}
      className={abierto ? `${estilos.pliegue} ${estilos.abierto}` : estilos.pliegue}
      inert={!abierto}
    >
      <div className={estilos.contenido}>{montado && children}</div>
    </div>
  )
}
