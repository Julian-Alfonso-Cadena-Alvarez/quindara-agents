import { estiloEntrada, type Entrada } from './entrada.ts'
import estilos from './Linea.module.css'

interface Props {
  hacia: 'abajo' | 'izquierda' | 'derecha'
  /** Lo que hay al final ya ocurrió. */
  activa: boolean
  entrada?: Entrada
}

/** Trazo decorativo que llena a quien lo contiene; al activarse se dibuja encima del gris. */
export function Linea({ hacia, activa, entrada }: Props) {
  const clases = [estilos.luz, estilos[hacia]]
  if (entrada) clases.push(estilos.dibujar)
  return (
    <span className={estilos.linea} aria-hidden="true">
      {activa && <span className={clases.join(' ')} style={estiloEntrada(entrada)} />}
    </span>
  )
}
