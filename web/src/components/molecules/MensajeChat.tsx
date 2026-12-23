import type { Escritura } from '../../api/escritor.ts'
import estilos from './MensajeChat.module.css'
import { TextoConCifras } from './TextoConCifras.tsx'
import { TextoEscribiendose } from './TextoEscribiendose.tsx'

interface Props {
  autor: string
  texto: string
  propio?: boolean
  /** Mientras se escribe. Sin esto, el texto se ve completo. */
  escritura?: Escritura
}

/** El texto se pinta tal cual: nunca como HTML ni Markdown. */
export function MensajeChat({ autor, texto, propio = false, escritura }: Props) {
  const clases = [propio ? estilos.propio : estilos.agente]
  if (propio && escritura) clases.push(estilos.borrador)
  return (
    <div className={clases.join(' ')} data-escribiendo={escritura ? true : undefined}>
      <p className={estilos.autor}>{autor}</p>
      <p className={estilos.texto}>
        {escritura ? (
          <TextoEscribiendose texto={texto} escritura={escritura} conCifras={!propio} />
        ) : propio ? (
          texto
        ) : (
          <TextoConCifras texto={texto} />
        )}
      </p>
    </div>
  )
}
