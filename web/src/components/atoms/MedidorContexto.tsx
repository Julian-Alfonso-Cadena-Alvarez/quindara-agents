import { TURNOS_HISTORIAL } from '../../api/historial.ts'
import estilos from './MedidorContexto.module.css'

interface Props {
  /** Preguntas en el contexto; fuera de 0 a 6 se ajusta al extremo. */
  llenas: number
  /** La última llena es la que se acaba de sumar. */
  nueva?: boolean
}

/** Decorativo: quien lo usa escribe la cuenta. */
export function MedidorContexto({ llenas, nueva = false }: Props) {
  const ultima = Math.min(llenas, TURNOS_HISTORIAL) - 1
  return (
    <span className={estilos.medidor} aria-hidden="true">
      {Array.from({ length: TURNOS_HISTORIAL }, (_, i) => {
        const estado = i > ultima ? 'vacia' : nueva && i === ultima ? 'nueva' : 'llena'
        return <span key={i} className={estilos[estado]} data-casilla={estado} />
      })}
    </span>
  )
}
