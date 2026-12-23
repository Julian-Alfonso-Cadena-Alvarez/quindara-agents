import { useId, type ReactNode } from 'react'

import estilos from './Seccion.module.css'

interface Props {
  titulo: string
  /** Sobre el plano azul y a todo el ancho: lo que pasa por dentro. */
  plano?: boolean
  children: ReactNode
}

/** Sección del inicio: el título a la izquierda y el contenido a la derecha. */
export function Seccion({ titulo, plano = false, children }: Props) {
  const id = useId()
  return (
    <section
      className={plano ? `${estilos.seccion} ${estilos.plano}` : estilos.seccion}
      aria-labelledby={id}
    >
      <h2 id={id} className={estilos.titulo}>
        {titulo}
      </h2>
      <div className={estilos.contenido}>{children}</div>
    </section>
  )
}
