import { useId, useMemo, type ReactNode } from 'react'

import type { Movimiento } from '../../api/animacion.ts'
import type { Escribiendo } from '../../api/escritor.ts'
import type { Herramienta } from '../../api/eventos.ts'
import { historialDe } from '../../api/historial.ts'
import type { Turno } from '../../api/turnos.ts'
import { useLlegadas } from '../../api/useLlegadas.ts'
import { usePantallaAncha } from '../../api/usePantallaAncha.ts'
import { useSeguirFinal } from '../../api/useSeguirFinal.ts'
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
  /** El último mensaje o la última respuesta, mientras se escribe. */
  escribiendo?: Escribiendo | null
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
  /** Lo que pasó después de la respuesta, por ejemplo la decisión de un asesor. */
  cierre?: (turno: Turno) => ReactNode
  /** Lo que espera una decisión de quien conversa: sale junto a la barra del pie. */
  solicitud?: ReactNode
  /** Se eligió ver el recorrido de una pregunta anterior. */
  onVerAnterior?: () => void
  /** Se abrió, en otra pestaña, una sección que citó un agente. */
  onAbrirFuente?: () => void
}

export function Conversacion({
  titulo,
  usuario,
  turnos,
  enCurso,
  escribiendo = null,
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
  cierre,
  solicitud,
  onVerAnterior,
  onAbrirFuente,
}: Props) {
  const idTitulo = useId()
  // El recorrido empieza cuando la pregunta se envía, no mientras se escribe.
  const preguntando = escribiendo?.tipo === 'pregunta'
  const enviados = useMemo(() => (preguntando ? turnos.slice(0, -1) : turnos), [turnos, preguntando])
  const porDecidir = Boolean(solicitud)
  const cambio = useMemo(() => [enviados, cierre, porDecidir], [enviados, cierre, porDecidir])
  const activo = enCurso || escribiendo !== null || porDecidir
  const final = useSeguirFinal(cambio, activo, corrida)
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
                enCurso={enCurso && !preguntando && turno === ultimo}
                escribiendo={turno === ultimo ? escribiendo : null}
                recorrido={
                  !ancha &&
                  enviados.includes(turno) && (
                    <RecorridoPregunta
                      turno={turno}
                      historial={historialDe(turnos, turno.numero)}
                      usuario={usuario}
                      abierto={(enCurso || pausado) && turno === ultimo}
                      movimiento={movimiento}
                      compacto
                    />
                  )
                }
                extra={extra}
                cierre={cierre?.(turno)}
                onAbrirFuente={onAbrirFuente}
              />
            ))}
          </ol>
          {aviso && <div className={estilos.aviso}>{aviso}</div>}
        </div>
        {ancha && (
          <div className={estilos.recorrido}>
            <ColumnaRecorrido
              key={corrida}
              turnos={enviados}
              usuario={usuario}
              abierto={(enCurso || pausado) && !preguntando}
              movimiento={movimiento}
              onVerAnterior={onVerAnterior}
            />
          </div>
        )}
      </div>
      <div className={estilos.pie}>
        {solicitud}
        {pie}
      </div>
      {/* Después de la barra fija: al llegar aquí ya no tapa nada, sea cual sea su alto. */}
      <div ref={final} />
      <SoloLector anuncia>{anuncio}</SoloLector>
    </section>
  )
}
