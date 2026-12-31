import { nombreAgente, TEXTOS } from '../../contenido/textos.ts'
import { Puntos } from '../atoms/Puntos.tsx'
import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './EsperaRespuesta.module.css'
import { MensajeChat } from './MensajeChat.tsx'

/** Quien va a responder, con los puntos donde empezará su texto. */
export function EsperaRespuesta({ quien }: { quien: string }) {
  return (
    <div className={estilos.espera}>
      <MensajeChat quien={quien} autor={nombreAgente(quien)}>
        <Puntos />
        <SoloLector>{TEXTOS.conversacion.trabajando}</SoloLector>
      </MensajeChat>
    </div>
  )
}
