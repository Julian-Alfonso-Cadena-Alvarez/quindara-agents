import { estiloEntrada, type Entrada } from './entrada.ts'
import estilos from './Flecha.module.css'
import { Linea } from './Linea.tsx'

interface Props {
  hacia: 'abajo' | 'izquierda' | 'derecha'
  /** El paso al que llega ya ocurrió. */
  activa: boolean
  /** Sale de otra línea y no de una caja: empieza pegada a ella. */
  continua?: boolean
  /** Un camino que existe pero nadie recorrió. */
  sinPunta?: boolean
  entrada?: Entrada
}

/** Decorativa: el orden lo da la lista. Llena el espacio que le deje quien la usa. */
export function Flecha({ hacia, activa, continua = false, sinPunta = false, entrada }: Props) {
  const clases = [estilos.flecha, estilos[hacia]]
  if (continua) clases.push(estilos.continua)
  if (sinPunta) clases.push(estilos.sinPunta)
  return (
    <span className={clases.join(' ')} aria-hidden="true">
      <span className={estilos.trazo}>
        <Linea hacia={hacia} activa={activa} entrada={entrada} />
      </span>
      {!sinPunta && (
        <span className={estilos.punta}>
          {activa && (
            <span
              className={entrada ? `${estilos.luz} ${estilos.encender}` : estilos.luz}
              style={estiloEntrada(entrada)}
            />
          )}
        </span>
      )}
    </span>
  )
}
