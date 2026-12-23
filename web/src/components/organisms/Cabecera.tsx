import { TEXTOS } from '../../contenido/textos.ts'
import estilos from './Cabecera.module.css'

export function Cabecera() {
  return (
    <h1 className={estilos.titular} tabIndex={-1}>
      {TEXTOS.titular}
    </h1>
  )
}
