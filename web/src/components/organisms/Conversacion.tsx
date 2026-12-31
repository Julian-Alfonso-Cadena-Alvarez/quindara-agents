import { useId, useMemo, type ReactNode } from 'react'

import type { DecisionAcuerdo } from '../../api/acuerdo.ts'
import type { Movimiento } from '../../api/animacion.ts'
import type { Escribiendo } from '../../api/escritor.ts'
import type { Herramienta } from '../../api/eventos.ts'
import type { Contexto } from '../../api/grabacion.ts'
import { historialDe } from '../../api/historial.ts'
import { idPregunta, terminado, type Turno } from '../../api/turnos.ts'
import { useAcompanar } from '../../api/useAcompanar.ts'
import { contarPasos, useDetras } from '../../api/useDetras.ts'
import { useLlegadas } from '../../api/useLlegadas.ts'
import { usePantallaAncha } from '../../api/usePantallaAncha.ts'
import { useSeguirFinal } from '../../api/useSeguirFinal.ts'
import { useSinSalto } from '../../api/useSinSalto.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { SoloLector } from '../atoms/SoloLector.tsx'
import { DecisionAsesor } from '../molecules/DecisionAsesor.tsx'
import { ColumnaDetras } from './ColumnaDetras.tsx'
import { CreditosPersona } from './CreditosPersona.tsx'
import { DetrasRespuesta } from './DetrasRespuesta.tsx'
import { TurnoConversacion, type AccesoDetras } from './TurnoConversacion.tsx'
import estilos from './Conversacion.module.css'

interface Props {
  titulo: string
  /** Nombre corto: firma sus mensajes. */
  usuario: string
  /** Nombre completo, como está en la base. */
  nombre: string
  /** Lo que hay en la base sobre la persona; `null` si no se sabe. */
  ficha: Contexto | null
  turnos: readonly Turno[]
  /** Hay más por llegar: el último turno muestra que el agente trabaja. */
  enCurso: boolean
  /** El último mensaje o la última respuesta, mientras se escribe. */
  escribiendo?: Escribiendo | null
  /** Cambia al empezar de nuevo: el panel se limpia. */
  corrida: string | number
  /** Mensajes que envió quien conversa: con cada uno, la página vuelve al final. */
  enviosPropios?: number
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
  /** Lo que un asesor ya decidió sobre los acuerdos pedidos en un turno. */
  decisiones?: (turno: Turno) => readonly DecisionAcuerdo[]
  /** Lo que espera una decisión de quien conversa: sale junto a la barra del pie. */
  solicitud?: ReactNode
  /** Se eligió leer el detrás de una respuesta mientras la conversación sigue. */
  onElegirAnterior?: () => void
  /** Se abrieron todos los datos de la persona. */
  onAbrirDatos?: () => void
  /** Se abrió, en otra pestaña, una sección que citó un agente. */
  onAbrirFuente?: () => void
}

const NINGUNO: ReadonlySet<number> = new Set()

export function Conversacion({
  titulo,
  usuario,
  nombre,
  ficha,
  turnos,
  enCurso,
  escribiendo = null,
  corrida,
  enviosPropios = 0,
  pausado = false,
  velocidad = 1,
  saltada = false,
  anuncio,
  datos,
  inicio,
  aviso,
  pie,
  extra,
  decisiones,
  solicitud,
  onElegirAnterior,
  onAbrirDatos,
  onAbrirFuente,
}: Props) {
  const idTitulo = useId()
  // El detrás empieza cuando la pregunta se envía, no mientras se escribe.
  const preguntando = escribiendo?.tipo === 'pregunta'
  const enviados = useMemo(() => (preguntando ? turnos.slice(0, -1) : turnos), [turnos, preguntando])
  const porDecidir = Boolean(solicitud)
  const cambio = useMemo(
    () => [enviados, decisiones, porDecidir],
    [enviados, decisiones, porDecidir],
  )
  const activo = enCurso || escribiendo !== null || porDecidir
  const final = useSeguirFinal(cambio, activo, `${corrida} ${enviosPropios}`)
  const ancha = usePantallaAncha()
  const ultimo = turnos.at(-1)
  const enMarcha = enCurso || pausado
  // Una pregunta detenida o cortada no tiene un detrás que ver.
  const conDetras = useMemo(
    () => enviados.filter((t) => terminado(t) || (enMarcha && t === ultimo)),
    [enviados, enMarcha, ultimo],
  )
  const { visible, elegido, elegir, cerrar } = useDetras(conDetras, ancha, corrida)
  const mostrado = conDetras.find((t) => t.numero === visible) ?? null
  const desde = useLlegadas(contarPasos(ultimo), corrida, ancha)
  // Volver a una respuesta no repite su animación.
  const movimiento: Movimiento = { animar: !saltada && !elegido, pausado, velocidad, desde }
  const columna = useAcompanar(mostrado, movimiento.animar && mostrado === ultimo)
  const sinSalto = useSinSalto(visible)

  const detras = mostrado && (
    <DetrasRespuesta
      key={corrida}
      turno={mostrado}
      historial={historialDe(turnos, mostrado.numero)}
      usuario={usuario}
      nombre={nombre}
      ficha={ficha}
      decisiones={decisiones?.(mostrado)}
      ancha={ancha}
      abierto={enMarcha && mostrado === ultimo}
      movimiento={movimiento}
      onAbrirDatos={onAbrirDatos}
    />
  )
  const creditos = ficha && (
    <CreditosPersona
      nombre={nombre}
      ficha={ficha}
      consultados={NINGUNO}
      nivel={3}
      onAbrir={onAbrirDatos}
    />
  )

  function accesoA(turno: Turno): AccesoDetras | undefined {
    if (!terminado(turno)) return undefined
    const { numero } = turno
    const abierto = turno === mostrado
    if (ancha) {
      return {
        abierto,
        onAbrir: () => {
          elegir(numero)
          if (turno !== conDetras.at(-1)) onElegirAnterior?.()
          // El botón desaparece: quien usa el teclado sigue en lo que abrió.
          columna.current?.focus({ preventScroll: true })
        },
      }
    }
    // Lo que se cierra más arriba no debe mover el mensaje que se tocó.
    const cambiar = (accion: () => void) => {
      sinSalto(document.getElementById(idPregunta(numero)))
      accion()
    }
    return {
      abierto,
      onAbrir: () => {
        cambiar(() => elegir(numero))
        onElegirAnterior?.()
      },
      onCerrar: () => cambiar(cerrar),
      panel: abierto && detras,
    }
  }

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
                detras={accesoA(turno)}
                extra={extra}
                cierre={decisiones?.(turno).map(({ acuerdoId, estado }) => (
                  <DecisionAsesor key={acuerdoId} acuerdoId={acuerdoId} decision={estado} />
                ))}
                onAbrirFuente={onAbrirFuente}
              />
            ))}
          </ol>
          {!ancha && !enMarcha && conDetras.length === 0 && creditos && (
            <div className={estilos.creditos}>{creditos}</div>
          )}
          {aviso && <div className={estilos.aviso}>{aviso}</div>}
        </div>
        {ancha && (
          <div className={estilos.panel}>
            <ColumnaDetras ref={columna} conSolicitud={porDecidir}>
              {detras ?? (
                <div className={estilos.antes}>
                  <p className={estilos.vacio}>{TEXTOS.detras.vacio}</p>
                  {creditos}
                </div>
              )}
            </ColumnaDetras>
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
