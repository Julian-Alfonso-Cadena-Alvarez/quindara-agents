import type { Fuente, Herramienta } from '../../api/eventos.ts'
import { enlaceSeccion } from '../../api/rutas.ts'
import { nombreHerramienta } from '../../contenido/herramientas.ts'
import { enumerar, nombreAgente, TEXTOS } from '../../contenido/textos.ts'
import { Icono } from '../atoms/Icono.tsx'
import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './UsadoEnRespuesta.module.css'

interface Props {
  fuentes: readonly Fuente[]
  herramientas: readonly Herramienta[]
  /** Quien responde: la herramienta de otro agente dice de quién es. */
  agente: string | null
  /** Mientras se escribe la respuesta, ya ocupa su lugar. */
  oculta: boolean
  onAbrirFuente?: () => void
}

const textos = TEXTOS.conversacion

/** Documentos citados y herramientas de una respuesta. Los enlaces abren aparte para no perder la conversación. */
export function UsadoEnRespuesta({ fuentes, herramientas, agente, oculta, onAbrirFuente }: Props) {
  const secciones = new Map(fuentes.map((f) => [`${f.documento}/${f.ancla}`, f]))
  const documentos = new Set(fuentes.map((f) => f.documento))
  const usadas = new Set(
    herramientas.map((h) => {
      const nombre = nombreHerramienta(h.nombre)
      return h.agente === agente ? nombre : textos.deOtro(nombre, nombreAgente(h.agente))
    }),
  )
  if (secciones.size === 0 && usadas.size === 0) return null
  return (
    <div className={oculta ? `${estilos.usado} ${estilos.oculta}` : estilos.usado}>
      {secciones.size > 0 && (
        <div className={estilos.linea}>
          <Icono nombre="documento" />
          <div>
            {textos.documento(documentos.size)}{' '}
            <ul className={estilos.secciones}>
              {[...secciones].map(([clave, { documento, titulo, seccion, ancla }]) => (
                <li key={clave}>
                  <a
                    href={enlaceSeccion(documento, ancla)}
                    target="_blank"
                    rel="noopener"
                    onClick={onAbrirFuente}
                  >
                    {textos.seccion(titulo, seccion)}
                    <SoloLector> {textos.otraPestana}</SoloLector>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {usadas.size > 0 && (
        <div className={estilos.linea}>
          <Icono nombre="herramienta" />
          <p>
            {textos.herramienta(usadas.size)}{' '}
            <span className={estilos.herramientas}>{enumerar(usadas)}</span>
          </p>
        </div>
      )}
    </div>
  )
}
