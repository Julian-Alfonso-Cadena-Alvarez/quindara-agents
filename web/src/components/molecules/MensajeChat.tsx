import type { MouseEvent, ReactNode } from 'react'

import type { Escritura } from '../../api/escritor.ts'
import { SALIDA_MS } from '../../api/ritmo.ts'
import { useSalida } from '../../api/useSalida.ts'
import { Avatar } from '../atoms/Avatar.tsx'
import { Fundido } from '../atoms/Fundido.tsx'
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
  /** Lo que se lee. Falta mientras se espera: el globo trae `children`. */
  texto?: string
  children?: ReactNode
  propio?: boolean
  /** Mientras se escribe. Sin esto, el texto se ve completo. */
  escritura?: Escritura
  /** Dentro del globo, debajo del texto. */
  pie?: ReactNode
  /** Tocar el globo hace lo mismo que un botón que está cerca, así que no recibe el foco. */
  onTocar?: () => void
  /** Su detrás está a la vista. */
  activo?: boolean
  /** El globo se abre desde el tamaño del de los puntos. */
  crece?: boolean
  /** Se llevó al final de una vez: las palabras que faltaban no terminan de aparecer. */
  saltada?: boolean
}

/** Un enlace, un botón o un texto que se está seleccionando no cuentan como tocar el mensaje. */
function esToque({ target }: MouseEvent): boolean {
  if (target instanceof Element && target.closest('a, button')) return false
  return !window.getSelection()?.toString()
}

/** El texto se pinta tal cual: nunca como HTML ni Markdown. */
export function MensajeChat({
  quien,
  autor,
  texto = '',
  children,
  propio = false,
  escritura,
  pie,
  onTocar,
  activo = false,
  crece = false,
  saltada = false,
}: Props) {
  // Al terminar, las últimas palabras todavía están apareciendo.
  const apareciendo = useSalida(escritura !== undefined, SALIDA_MS.palabra) && !saltada
  const clases = [estilos.mensaje]
  if (propio) clases.push(estilos.propio)
  if (onTocar) clases.push(estilos.tocable)
  if (activo) clases.push(estilos.activo)
  if (crece) clases.push(estilos.crece)
  const color = COLORES.get(quien)
  return (
    <div
      className={clases.join(' ')}
      data-mensaje
      data-escribiendo={escritura ? true : undefined}
    >
      <Fundido clave={quien}>
        <Avatar quien={quien} />
      </Fundido>
      <div className={estilos.contenido}>
        <Fundido clave={quien}>
          <p className={color ? `${estilos.autor} ${color}` : estilos.autor}>{autor}</p>
        </Fundido>
        <div
          className={estilos.globo}
          onClick={onTocar && ((evento) => esToque(evento) && onTocar())}
        >
          {children ?? (
            <p className={estilos.texto}>
              {apareciendo ? (
                <TextoEscribiendose texto={texto} escritura={escritura} />
              ) : propio ? (
                texto
              ) : (
                <TextoConCifras texto={texto} />
              )}
            </p>
          )}
          {pie}
        </div>
      </div>
    </div>
  )
}
