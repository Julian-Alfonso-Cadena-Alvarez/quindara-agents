import { formatearFecha, TEXTOS } from '../../contenido/textos.ts'
import estilos from './DatosGrabacion.module.css'

export function DatosGrabacion({ fecha, modelo }: { fecha: string; modelo: string }) {
  return (
    <dl className={estilos.datos}>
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
  )
}
