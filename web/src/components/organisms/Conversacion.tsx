import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import type { DecisionAcuerdo } from '../../api/acuerdo.ts'
import type { Movimiento } from '../../api/animacion.ts'
import { atiendeEn } from '../../api/atiende.ts'
import type { Escribiendo } from '../../api/escritor.ts'
import type { Herramienta } from '../../api/eventos.ts'
import type { Contexto } from '../../api/grabacion.ts'
import { historialDe } from '../../api/historial.ts'
import { prefiereMenosMovimiento } from '../../api/preferencias.ts'
import { terminado, type Turno } from '../../api/turnos.ts'
import { useAcompanar } from '../../api/useAcompanar.ts'
import { contarPasos, useDetras } from '../../api/useDetras.ts'
import { useHilo } from '../../api/useHilo.ts'
import { useLlegadas } from '../../api/useLlegadas.ts'
import { usePantallaAncha } from '../../api/usePantallaAncha.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { Apertura } from '../atoms/Apertura.tsx'
import { SoloLector } from '../atoms/SoloLector.tsx'
import { EncabezadoChat } from '../molecules/EncabezadoChat.tsx'
import { ColumnaDetras } from './ColumnaDetras.tsx'
import { CreditosPersona } from './CreditosPersona.tsx'
import { DetrasRespuesta, type Diagrama } from './DetrasRespuesta.tsx'
import { HojaDetras } from './HojaDetras.tsx'
import type { AccesoDetras } from './RespuestaChat.tsx'
import { TurnoConversacion } from './TurnoConversacion.tsx'
import estilos from './Conversacion.module.css'

interface Props {
  titulo: string
  /** De dónde sale: una grabación, con su fecha, o el chat en vivo. */
  etiqueta: string
  /** Lo que se puede hacer con la conversación entera, en el encabezado. */
  accion?: ReactNode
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
  /** Mensajes que envió quien conversa: con cada uno, el hilo vuelve al final. */
  enviosPropios?: number
  /** Congela la animación del recorrido. */
  pausado?: boolean
  velocidad?: number
  /** Apareció completa de una vez: no hay nada que animar. */
  saltada?: boolean
  /** Empieza a la vista en esta pregunta, y no al final. */
  abrirEn?: number
  /** Lo único que se lee solo en un lector de pantalla; el resto se recorre a mano. */
  anuncio: string
  /** Lo que además se lee si cambia mientras la hoja del detrás tapa la página. */
  anunciosEnHoja?: readonly string[]
  /** Sobre la conversación: lo primero del hilo. */
  datos?: ReactNode
  /** Se muestra si todavía no hay turnos. */
  inicio?: ReactNode
  aviso?: ReactNode
  /** Debajo del hilo, siempre a la vista: controles de la grabación o formulario. */
  pie: ReactNode
  /** Lo que ofrece una herramienta usada, por ejemplo la descarga del certificado. */
  extra?: (herramienta: Herramienta) => ReactNode
  /** Lo que un asesor ya decidió sobre los acuerdos pedidos en un turno. */
  decisiones?: (turno: Turno) => readonly DecisionAcuerdo[]
  /** Lo que espera una decisión de quien conversa: sale encima del pie o, en ancho, sobre el detrás. */
  solicitud?: ReactNode
  /** Se lee el detrás de una respuesta mientras la conversación sigue. */
  onElegirAnterior?: () => void
  /** Se abrieron todos los datos de la persona. */
  onAbrirDatos?: () => void
  /** Se abrió, en otra pestaña, una sección que citó un agente. */
  onAbrirFuente?: () => void
}

/** Cómo dejó la persona el detrás: vale para las demás preguntas, hasta empezar de nuevo. */
interface Dejado {
  corrida: string | number
  diagrama?: Diagrama
  /** Todos los datos de la persona están a la vista. */
  datos?: boolean
}

const NINGUNO: ReadonlySet<number> = new Set()

export function Conversacion({
  titulo,
  etiqueta,
  accion,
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
  abrirEn,
  anuncio,
  anunciosEnHoja,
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
  const conAviso = Boolean(aviso)
  const cambio = useMemo(
    () => [enviados, decisiones, porDecidir, conAviso],
    [enviados, decisiones, porDecidir, conAviso],
  )
  const ultimo = turnos.at(-1)
  // Lo que decide el asesor llega cuando la respuesta ya terminó.
  const conDecision = ultimo !== undefined && Boolean(decisiones?.(ultimo).length)
  const activo = enCurso || escribiendo !== null || porDecidir || conAviso || conDecision
  const hilo = useHilo({
    cambio,
    activo,
    retomar: `${corrida} ${enviosPropios}`,
    suave: !saltada && !prefiereMenosMovimiento(),
    saltada,
    abrirEn,
  })
  const ancha = usePantallaAncha()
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
  const [guardado, setDejado] = useState<Dejado>({ corrida })
  const dejado: Dejado = guardado.corrida === corrida ? guardado : { corrida }
  const alternarDatos = (datos: boolean) => {
    setDejado({ ...dejado, datos })
    if (datos) onAbrirDatos?.()
  }
  const { panel: columna, alEntrar } = useAcompanar(mostrado, movimiento.animar && mostrado === ultimo)
  const enHoja = !ancha && mostrado !== null
  const habiaHoja = useRef(false)
  useLayoutEffect(() => {
    // La hoja tapa el chat, también si aparece al girar: detiene la grabación aunque sea la última.
    if (enHoja) onElegirAnterior?.()
    // Al girar a ancha ya no están ni la hoja ni el botón que la abrió.
    else if (ancha && habiaHoja.current) columna.current?.focus({ preventScroll: true })
    habiaHoja.current = enHoja
  }, [enHoja, ancha, columna, onElegirAnterior])

  const detras = mostrado && (
    <DetrasRespuesta
      key={corrida}
      turno={mostrado}
      historial={historialDe(turnos, mostrado.numero)}
      usuario={usuario}
      nombre={nombre}
      ficha={ficha}
      decisiones={decisiones?.(mostrado)}
      abierto={enMarcha && mostrado === ultimo}
      movimiento={movimiento}
      datosAbiertos={dejado.datos}
      onDatos={alternarDatos}
      diagramaInicial={dejado.diagrama}
      onDiagrama={(diagrama) => setDejado({ ...dejado, diagrama })}
    />
  )
  const creditos = ficha && (
    <CreditosPersona
      nombre={nombre}
      ficha={ficha}
      consultados={NINGUNO}
      nivel={3}
      abiertos={dejado.datos}
      onAlternar={alternarDatos}
    />
  )

  function accesoA(turno: Turno): AccesoDetras | undefined {
    if (!terminado(turno)) return undefined
    const { numero } = turno
    return {
      abierto: turno === mostrado,
      enHoja: !ancha,
      onAbrir: () => {
        elegir(numero)
        if (ancha && turno !== conDetras.at(-1)) onElegirAnterior?.()
        // En ancho el botón desaparece: quien usa el teclado sigue en lo que abrió.
        columna.current?.focus({ preventScroll: true })
      },
    }
  }

  return (
    <div className={estilos.zona}>
      <section
        className={pausado ? `${estilos.chat} ${estilos.pausado}` : estilos.chat}
        aria-labelledby={idTitulo}
      >
        <EncabezadoChat
          id={idTitulo}
          titulo={titulo}
          {...atiendeEn(turnos, enMarcha, preguntando)}
          etiqueta={etiqueta}
          accion={accion}
        />
        {/* Recibe el foco para poder desplazarlo con el teclado, como antes la página. */}
        <div
          ref={hilo}
          className={estilos.hilo}
          role="group"
          aria-labelledby={idTitulo}
          tabIndex={0}
        >
          <div className={estilos.contenido}>
            {datos && <div className={estilos.datos}>{datos}</div>}
            {turnos.length === 0 && inicio && <p className={estilos.inicio}>{inicio}</p>}
            <ol>
              {turnos.map((turno) => (
                <TurnoConversacion
                  key={`${corrida} ${turno.numero}`}
                  turno={turno}
                  usuario={usuario}
                  enCurso={enMarcha && !preguntando && turno === ultimo}
                  saltada={saltada}
                  escribiendo={turno === ultimo ? escribiendo : null}
                  detras={accesoA(turno)}
                  extra={extra}
                  decisiones={decisiones?.(turno)}
                  onAbrirFuente={onAbrirFuente}
                />
              ))}
            </ol>
            {!ancha && !enMarcha && conDetras.length === 0 && creditos && (
              <div className={estilos.creditos}>{creditos}</div>
            )}
            {/* Es lo último que hay que leer: el hilo lo trae a la vista como a un mensaje. */}
            {aviso && (
              <div className={estilos.alFinal}>
                <Apertura anima={!saltada}>
                  <div className={estilos.aviso} data-mensaje>
                    {aviso}
                  </div>
                </Apertura>
              </div>
            )}
          </div>
        </div>
        <div className={estilos.pie}>
          {solicitud}
          {pie}
        </div>
        <SoloLector anuncia>{anuncio}</SoloLector>
      </section>
      {ancha ? (
        <ColumnaDetras
          ref={columna}
          clave={mostrado?.numero ?? 'vacio'}
          alEntrar={alEntrar}
          conSolicitud={porDecidir}
        >
          {detras ?? (
            <div className={estilos.antes}>
              <p className={estilos.vacio}>{TEXTOS.detras.vacio}</p>
              {creditos}
            </div>
          )}
        </ColumnaDetras>
      ) : (
        <HojaDetras abierta={mostrado !== null} onCerrar={cerrar} anuncios={anunciosEnHoja}>
          {detras}
        </HojaDetras>
      )}
    </div>
  )
}
