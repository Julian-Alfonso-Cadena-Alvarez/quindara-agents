import { useEffect, useId, useRef, type ReactNode } from 'react'

import type { Turno } from '../../api/turnos.ts'
import { nombreAgente, TEXTOS } from '../../contenido/textos.ts'
import { SoloLector } from '../atoms/SoloLector.tsx'
import type { Herramienta } from './PanelAgente.tsx'
import { TurnoConversacion } from './TurnoConversacion.tsx'
import estilos from './Conversacion.module.css'

interface Props {
  titulo: string
  usuario: string
  turnos: readonly Turno[]
  /** Hay más por llegar: el último turno muestra que el agente trabaja. */
  enCurso: boolean
  /** Lo único que se lee solo en un lector de pantalla; el resto se recorre a mano. */
  anuncio: string
  datos?: ReactNode
  /** Se muestra si todavía no hay turnos. */
  inicio?: ReactNode
  aviso?: ReactNode
  /** Barra fija al pie: controles de la grabación o formulario. */
  pie: ReactNode
  extra?: (herramienta: Herramienta) => ReactNode
}

/** Fracción de la pantalla: más lejos que esto, la persona se fue a leer otra parte. */
const DISTANCIA_MAXIMA = 0.6

/** Acompaña lo que va llegando, sin mover la página si la persona está leyendo más arriba. */
function useSeguirFinal(cambio: unknown, activo: boolean) {
  const final = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!activo || final.current === null) return
    const falta = final.current.getBoundingClientRect().bottom - window.innerHeight
    if (falta < window.innerHeight * DISTANCIA_MAXIMA) {
      final.current.scrollIntoView?.({ block: 'nearest' })
    }
  }, [cambio, activo])
  return final
}

export function Conversacion({
  titulo,
  usuario,
  turnos,
  enCurso,
  anuncio,
  datos,
  inicio,
  aviso,
  pie,
  extra,
}: Props) {
  const idTitulo = useId()
  const final = useSeguirFinal(turnos, enCurso)
  const agente = turnos.at(-1)?.agente ?? null
  return (
    <section className={estilos.hoja} aria-labelledby={idTitulo}>
      <header className={estilos.encabezado}>
        <h2 id={idTitulo} className={estilos.titulo}>
          {titulo}
        </h2>
        <p>
          {TEXTOS.conversacion.agenteActivo}:{' '}
          <strong className={estilos.agente}>
            {agente === null ? TEXTOS.conversacion.sinAgente : nombreAgente(agente)}
          </strong>
        </p>
        {datos}
      </header>
      {turnos.length === 0 && inicio && <p className={estilos.inicio}>{inicio}</p>}
      <ol>
        {turnos.map((turno, i) => (
          <TurnoConversacion
            key={turno.numero}
            turno={turno}
            usuario={usuario}
            enCurso={enCurso && i === turnos.length - 1}
            extra={extra}
          />
        ))}
      </ol>
      {aviso && <div className={estilos.aviso}>{aviso}</div>}
      <div ref={final} className={estilos.final} />
      <div className={estilos.pie}>{pie}</div>
      <SoloLector>{anuncio}</SoloLector>
    </section>
  )
}
