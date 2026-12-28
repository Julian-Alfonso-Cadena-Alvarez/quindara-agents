import type { EstadoDecidido } from '../../api/acuerdo.ts'
import { TEXTOS } from '../../contenido/textos.ts'

interface Props {
  acuerdoId: number
  decision: EstadoDecidido
}

/** Lo que decidió el asesor, dentro de la conversación. */
export function DecisionAsesor({ acuerdoId, decision }: Props) {
  return (
    <p>
      <strong>{TEXTOS.asesor.enElChat[decision](acuerdoId)}</strong>
    </p>
  )
}
