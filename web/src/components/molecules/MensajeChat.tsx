import type { ReactNode } from 'react'

import type { Escritura } from '../../api/escritor.ts'
import { Avatar } from '../atoms/Avatar.tsx'
import estilos from './MensajeChat.module.css'
import { TextoConCifras } from './TextoConCifras.tsx'
import { TextoEscribiendose } from './TextoEscribiendose.tsx'

/** Un Map, como en `Avatar`; los demás quedan en gris. */
const COLORES = new Map([
  ['orquestador', estilos.orquestador],
  ['estado_cuenta', estilos.estadoCuenta],
  ['atencion_cliente', estilos.atencionCliente],
  ['cobranza', estilos.cobranza],
  ['talento_humano', estilos.talentoHumano],
])

interface Props {
  /** `cliente`, `aviso`, `orquestador` o el código de un agente: da el dibujo y el color. */
  quien: string
  autor: string
  texto: string
  propio?: boolean
  /** Mientras se escribe. Sin esto, el texto se ve completo. */
  escritura?: Escritura
  /** Dentro del globo, debajo del texto. */
  pie?: ReactNode
}

/** El texto se pinta tal cual: nunca como HTML ni Markdown. */
export function MensajeChat({ quien, autor, texto, propio = false, escritura, pie }: Props) {
  const clases = [estilos.mensaje]
  if (propio) clases.push(estilos.propio)
  if (propio && escritura) clases.push(estilos.borrador)
  const color = COLORES.get(quien)
  return (
    <div className={clases.join(' ')} data-escribiendo={escritura ? true : undefined}>
      <Avatar quien={quien} />
      <div className={estilos.contenido}>
        <p className={color ? `${estilos.autor} ${color}` : estilos.autor}>{autor}</p>
        <div className={estilos.globo}>
          <p className={estilos.texto}>
            {escritura ? (
              <TextoEscribiendose texto={texto} escritura={escritura} conCifras={!propio} />
            ) : propio ? (
              texto
            ) : (
              <TextoConCifras texto={texto} />
            )}
          </p>
          {pie}
        </div>
      </div>
    </div>
  )
}
