import { useEffect, useId, useRef, type ReactNode } from 'react'

import type { Movimiento } from '../../api/animacion.ts'
import type { Herramienta } from '../../api/eventos.ts'
import type { Turno } from '../../api/turnos.ts'
import { useLlegadas } from '../../api/useLlegadas.ts'
import { usePantallaAncha } from '../../api/usePantallaAncha.ts'
import { SoloLector } from '../atoms/SoloLector.tsx'
import { ColumnaRecorrido } from './ColumnaRecorrido.tsx'
import { RecorridoPregunta } from './RecorridoPregunta.tsx'
import { TurnoConversacion } from './TurnoConversacion.tsx'
import estilos from './Conversacion.module.css'

interface Props {
  titulo: string
  usuario: string
  turnos: readonly Turno[]
  /** Hay más por llegar: el último turno muestra que el agente trabaja. */
  enCurso: boolean
  /** Cambia al empezar de nuevo: el recorrido se limpia. */
  corrida: string | number
  /** Congela la animación del recorrido. */
  pausado?: boolean
  velocidad?: number
  /** Apareció completa de una vez: no hay nada que animar. */
  saltada?: boolean
  /** Lo único que se lee solo en un lector de pantalla; el resto se recorre a mano. */
  anuncio: string
  datos?: ReactNode
  /** Se muestra si todavía no hay turnos. */
  inicio?: ReactNode
  aviso?: ReactNode
  /** Barra fija al pie: controles de la grabación o formulario. */
  pie: ReactNode
  /** Lo que ofrece una herramienta usada, por ejemplo la descarga del certificado. */
  extra?: (herramienta: Herramienta) => ReactNode
  /** Se eligió ver el recorrido de una pregunta anterior. */
  onVerAnterior?: () => void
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
  corrida,
  pausado = false,
  velocidad = 1,
  saltada = false,
  anuncio,
  datos,
  inicio,
  aviso,
  pie,
  extra,
  onVerAnterior,
}: Props) {
  const idTitulo = useId()
  const final = useSeguirFinal(turnos, enCurso)
  const ancha = usePantallaAncha()
  const ultimo = turnos.at(-1)
  const desde = useLlegadas(ultimo ? ultimo.primerPaso + ultimo.eventos.length : 0, corrida)
  const movimiento: Movimiento = { animar: !saltada, pausado, velocidad, desde }
  return (
    <section className={estilos.hoja} aria-labelledby={idTitulo}>
      <div className={estilos.cuerpo}>
        <div>
          <header className={estilos.encabezado}>
            <h2 id={idTitulo} className={estilos.titulo}>
              {titulo}
            </h2>
            {datos}
          </header>
          {turnos.length === 0 && inicio && <p className={estilos.inicio}>{inicio}</p>}
          <ol>
            {turnos.map((turno) => (
              <TurnoConversacion
                key={`${corrida} ${turno.numero}`}
                turno={turno}
                usuario={usuario}
                enCurso={enCurso && turno === ultimo}
                recorrido={
                  !ancha && (
                    <RecorridoPregunta
                      turno={turno}
                      usuario={usuario}
                      abierto={(enCurso || pausado) && turno === ultimo}
                      movimiento={movimiento}
                      compacto
                    />
                  )
                }
                extra={extra}
              />
            ))}
          </ol>
          {aviso && <div className={estilos.aviso}>{aviso}</div>}
          <div ref={final} className={estilos.final} />
        </div>
        {ancha && (
          <div className={estilos.recorrido}>
            <ColumnaRecorrido
              key={corrida}
              turnos={turnos}
              usuario={usuario}
              abierto={enCurso || pausado}
              movimiento={movimiento}
              onVerAnterior={onVerAnterior}
            />
          </div>
        )}
      </div>
      <div className={estilos.pie}>{pie}</div>
      <SoloLector anuncia>{anuncio}</SoloLector>
    </section>
  )
}
