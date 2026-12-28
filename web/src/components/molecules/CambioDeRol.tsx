import type { Ref } from 'react'

import { Retrato } from '../atoms/Retrato.tsx'
import estilos from './CambioDeRol.module.css'

interface Props {
  a: 'cliente' | 'asesor'
  titulo: string
  id: string
  /** Recibe el foco al abrirse la tarjeta. */
  ref?: Ref<HTMLHeadingElement>
}

/** Deja claro a nombre de quién se actúa ahora. */
export function CambioDeRol({ a, titulo, id, ref }: Props) {
  return (
    <header className={estilos.banda}>
      <div className={estilos.roles}>
        <Retrato rol={a === 'asesor' ? 'cliente' : 'asesor'} />
        <svg className={estilos.flecha} viewBox="0 0 26 16" aria-hidden="true">
          <path d="M2 8h20M16 2.5l6 5.5-6 5.5" />
        </svg>
        <Retrato rol={a} />
      </div>
      <h3 ref={ref} id={id} tabIndex={-1} className={estilos.titulo}>
        {titulo}
      </h3>
    </header>
  )
}
