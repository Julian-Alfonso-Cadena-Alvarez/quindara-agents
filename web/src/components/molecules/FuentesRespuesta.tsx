import type { Fuente } from '../../api/eventos.ts'
import { enlaceSeccion } from '../../api/rutas.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './FuentesRespuesta.module.css'

interface Props {
  fuentes: readonly Fuente[]
  /** Mientras se escribe la respuesta, ya ocupa su lugar. */
  oculta: boolean
  onAbrir?: () => void
}

const textos = TEXTOS.conversacion

/** Secciones de los lineamientos que citó el agente. Abren aparte para no perder la conversación. */
export function FuentesRespuesta({ fuentes, oculta, onAbrir }: Props) {
  if (fuentes.length === 0) return null
  return (
    <div className={oculta ? `${estilos.fuentes} ${estilos.oculta}` : estilos.fuentes}>
      <p className={estilos.rotulo}>{textos.fuente(fuentes.length)}</p>
      <ul className={estilos.lista}>
        {fuentes.map(({ documento, titulo, seccion, ancla }) => (
          <li key={`${documento}/${ancla}`}>
            <a
              href={enlaceSeccion(documento, ancla)}
              target="_blank"
              rel="noopener"
              onClick={onAbrir}
            >
              {seccion}
              <SoloLector> {textos.otraPestana}</SoloLector>
            </a>
            , en {titulo}
          </li>
        ))}
      </ul>
    </div>
  )
}
