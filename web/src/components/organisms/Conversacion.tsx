import { useId, useMemo, type ReactNode } from 'react'

import type { DecisionAcuerdo } from '../../api/acuerdo.ts'
import type { Movimiento } from '../../api/animacion.ts'
import { atiendeEn } from '../../api/atiende.ts'
import type { Escribiendo } from '../../api/escritor.ts'
import type { Herramienta } from '../../api/eventos.ts'
import type { Contexto } from '../../api/grabacion.ts'
import { historialDe } from '../../api/historial.ts'
import { prefiereMenosMovimiento } from '../../api/preferencias.ts'
import { idPregunta, terminado, type Turno } from '../../api/turnos.ts'
import { useAcompanar } from '../../api/useAcompanar.ts'
import { contarPasos, useDetras } from '../../api/useDetras.ts'
import { useHilo } from '../../api/useHilo.ts'
import { useLlegadas } from '../../api/useLlegadas.ts'
import { usePantallaAncha } from '../../api/usePantallaAncha.ts'
import { useSinSalto } from '../../api/useSinSalto.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { SoloLector } from '../atoms/SoloLector.tsx'
import { DecisionAsesor } from '../molecules/DecisionAsesor.tsx'
import { EncabezadoChat } from '../molecules/EncabezadoChat.tsx'
import { ColumnaDetras } from './ColumnaDetras.tsx'
import { CreditosPersona } from './CreditosPersona.tsx'
import { DetrasRespuesta } from './DetrasRespuesta.tsx'
import { TurnoConversacion, type AccesoDetras } from './TurnoConversacion.tsx'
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
  const activo = enCurso || escribiendo !== null || porDecidir || conAviso
  const hilo = useHilo({
    cambio,
    activo,
    retomar: `${corrida} ${enviosPropios}`,
    suave: !saltada && !prefiereMenosMovimiento(),
    saltada,
    abrirEn,
  })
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
  const sinSalto = useSinSalto(visible, hilo)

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
    <div className={estilos.zona}>
      <section className={estilos.chat} aria-labelledby={idTitulo}>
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
            {/* Es lo último que hay que leer: el hilo lo trae a la vista como a un mensaje. */}
            {aviso && (
              <div className={estilos.aviso} data-mensaje>
                {aviso}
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
      {ancha && (
        <ColumnaDetras ref={columna} conSolicitud={porDecidir}>
          {detras ?? (
            <div className={estilos.antes}>
              <p className={estilos.vacio}>{TEXTOS.detras.vacio}</p>
              {creditos}
            </div>
          )}
        </ColumnaDetras>
      )}
    </div>
  )
}
