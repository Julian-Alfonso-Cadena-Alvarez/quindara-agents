import { useId, type ReactNode } from 'react'

import estilos from './Seccion.module.css'

interface Props {
  titulo: string
  /** `id` del título, para llegar con un enlace. */
  ancla?: string
  /** El título arriba y no a la izquierda. */
  apilada?: boolean
  /** Sin él se ve la hoja. */
  fondo?: 'gris' | 'banda'
  /** Sigue a otra del mismo fondo: no repite el aire de arriba. */
  continua?: boolean
  children: ReactNode
}

/** Una franja del inicio, a todo el ancho. */
export function Seccion({
  titulo,
  ancla,
  apilada = false,
  fondo,
  continua = false,
  children,
}: Props) {
  const propio = useId()
  const id = ancla ?? propio
  const clases = [estilos.seccion]
  if (fondo) clases.push(estilos[fondo])
  if (!apilada) clases.push(estilos.columnas)
  if (continua) clases.push(estilos.continua)
  return (
    <section className={clases.join(' ')} aria-labelledby={id}>
      <h2 id={id} className={estilos.titulo} tabIndex={ancla ? -1 : undefined}>
        {titulo}
      </h2>
      <div className={estilos.contenido}>{children}</div>
    </section>
  )
}
