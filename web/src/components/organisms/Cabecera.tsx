import { TEXTOS } from '../../contenido/textos.ts'
import estilos from './Cabecera.module.css'

export function Cabecera() {
  return (
    <header className={estilos.cabecera}>
      <h1 className={estilos.titular}>{TEXTOS.titular}</h1>
      <p className={estilos.aclaracion}>{TEXTOS.aclaracion}</p>
    </header>
  )
}
