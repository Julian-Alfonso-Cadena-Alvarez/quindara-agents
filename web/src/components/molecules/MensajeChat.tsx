import estilos from './MensajeChat.module.css'
import { TextoConCifras } from './TextoConCifras.tsx'

interface Props {
  autor: string
  texto: string
  propio?: boolean
}

/** El texto se pinta tal cual: nunca como HTML ni Markdown. */
export function MensajeChat({ autor, texto, propio = false }: Props) {
  return (
    <div className={propio ? estilos.propio : estilos.agente}>
      <p className={estilos.autor}>{autor}</p>
      <p className={estilos.texto}>{propio ? texto : <TextoConCifras texto={texto} />}</p>
    </div>
  )
}
