import type { ReactNode } from 'react'

import type { Atiende } from '../../api/atiende.ts'
import { nombreAgente, TEXTOS } from '../../contenido/textos.ts'
import { Avatar } from '../atoms/Avatar.tsx'
import { Fundido } from '../atoms/Fundido.tsx'
import estilos from './EncabezadoChat.module.css'

interface Props extends Atiende {
  /** Del título: da nombre a la ventana. */
  id: string
  titulo: string
  /** De dónde sale la conversación. En el teléfono no cabe: también está al comienzo del hilo. */
  etiqueta: ReactNode
  accion?: ReactNode
}

const textos = TEXTOS.conversacion.estado

/** Siempre a la vista: qué conversación es, quién atiende y qué está haciendo. */
export function EncabezadoChat({ id, titulo, quien, estado, etiqueta, accion }: Props) {
  const texto = estado === 'atiende' ? textos.atiende(nombreAgente(quien)) : textos[estado]
  return (
    <header className={estilos.encabezado}>
      <div className={estilos.fila}>
        <Fundido clave={quien}>
          <Avatar quien={quien} />
        </Fundido>
        <div className={estilos.textos}>
          <h2 id={id} className={estilos.titulo}>
            {titulo}
          </h2>
          <Fundido clave={texto}>
            <p className={estilos.nota}>{texto}</p>
          </Fundido>
        </div>
        <p className={`${estilos.nota} ${estilos.etiqueta}`}>{etiqueta}</p>
        {accion}
      </div>
    </header>
  )
}
