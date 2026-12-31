import { formatearFecha, TEXTOS } from '../../contenido/textos.ts'
import estilos from './DatosGrabacion.module.css'

interface Props {
  fecha: string
  modelo: string
  /** Dirección del archivo original, si se enlaza aquí. */
  archivo?: string
}

export function DatosGrabacion({ fecha, modelo, archivo }: Props) {
  return (
    <div className={estilos.datos}>
      <dl className={estilos.lista}>
        <div className={estilos.dato}>
          <dt>{TEXTOS.grabacion.grabada}</dt>{' '}
          <dd className={estilos.valor}>
            <time dateTime={fecha}>{formatearFecha(fecha)}</time>
          </dd>
        </div>
        <div className={estilos.dato}>
          <dt>{TEXTOS.grabacion.modelo}</dt>{' '}
          <dd className={estilos.valor}>{modelo}</dd>
        </div>
      </dl>
      {archivo && (
        <a className={estilos.archivo} href={archivo}>
          {TEXTOS.grabacion.archivo}
        </a>
      )}
    </div>
  )
}
