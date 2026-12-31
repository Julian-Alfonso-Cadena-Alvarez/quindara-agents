import { AUTOR } from '../../contenido/autor.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './PedirCodigo.module.css'

const { sinCodigo, pedirCodigo } = TEXTOS.entrada

/** Cómo conseguir un código de acceso: se le pide a quien hizo la demo. */
export function PedirCodigo() {
  return (
    <p>
      {sinCodigo}{' '}
      <a className={estilos.enlace} href={AUTOR.linkedin} target="_blank" rel="noopener">
        {pedirCodigo}
        <SoloLector> {TEXTOS.conversacion.otraPestana}</SoloLector>
      </a>
      .
    </p>
  )
}
