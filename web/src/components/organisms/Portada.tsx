import type { ReactNode } from 'react'

import { RUTAS } from '../../api/rutas.ts'
import { INICIO } from '../../contenido/inicio.ts'
import { EnlaceBoton } from '../atoms/EnlaceBoton.tsx'
import estilos from './Portada.module.css'

interface Props {
  /** `null` mientras el código no sea público: el botón no aparece. */
  urlCodigo: string | null
  /** Una pregunta real con lo que consultó el agente. */
  ejemplo?: ReactNode
}

const textos = INICIO.portada

export function Portada({ urlCodigo, ejemplo }: Props) {
  return (
    <section className={ejemplo ? `${estilos.portada} ${estilos.doble}` : estilos.portada}>
      <div className={estilos.texto}>
        <h1 className={estilos.titular} tabIndex={-1}>
          {textos.titular}
        </h1>
        <p className={estilos.entrada}>{textos.texto}</p>
        <div className={estilos.acciones}>
          <EnlaceBoton variante="principal" href={RUTAS.demo}>
            {textos.demo}
          </EnlaceBoton>
          {urlCodigo !== null && <EnlaceBoton href={urlCodigo}>{textos.codigo}</EnlaceBoton>}
        </div>
        <p className={estilos.aclaracion}>{textos.aclaracion}</p>
      </div>
      {ejemplo && <div className={estilos.ejemplo}>{ejemplo}</div>}
    </section>
  )
}
