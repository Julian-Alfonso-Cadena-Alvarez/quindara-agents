import { idDetras } from '../../api/turnos.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { Icono } from '../atoms/Icono.tsx'
import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './VerDetras.module.css'

interface Props {
  /** La pregunta: distingue cada botón de los demás. */
  numero: number
  abierto: boolean
  onAbrir: () => void
  /** Si el panel va debajo, el botón también lo cierra. */
  onCerrar?: () => void
}

const textos = TEXTOS.detras

/** Abre el detrás de una respuesta. Si se ve a un lado, el de la que está abierta solo lo dice. */
export function VerDetras({ numero, abierto, onAbrir, onCerrar }: Props) {
  if (abierto && !onCerrar) return <p className={estilos.viendo}>{textos.viendo}</p>
  return (
    <button
      type="button"
      className={estilos.boton}
      aria-expanded={onCerrar && abierto}
      aria-controls={onCerrar && abierto ? idDetras(numero) : undefined}
      onClick={abierto ? onCerrar : onAbrir}
    >
      <span className={estilos.texto}>{textos.ver}</span> <SoloLector>{numero}</SoloLector>
      {onCerrar && <Icono nombre="abrir" />}
    </button>
  )
}
