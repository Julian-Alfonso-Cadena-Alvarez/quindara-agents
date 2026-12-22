import { TEXTOS } from '../../contenido/textos.ts'
import { Marca } from '../atoms/Marca.tsx'
import estilos from './Cabecera.module.css'

export function Cabecera() {
  return (
    <header className={estilos.cabecera}>
      <p className={estilos.marca}>
        <Marca />
        {TEXTOS.marca}
      </p>
      <h1 className={estilos.titular}>{TEXTOS.titular}</h1>
      <p className={estilos.aclaracion}>{TEXTOS.aclaracion}</p>
    </header>
  )
}
