import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'

import { programar, type Movimiento } from '../../api/animacion.ts'
import type { Historial } from '../../api/historial.ts'
import { armarRecorrido } from '../../api/recorrido.ts'
import type { Turno } from '../../api/turnos.ts'
import { herramientasDe } from '../../contenido/herramientas.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import type { Entrada } from '../atoms/entrada.ts'
import { SoloLector } from '../atoms/SoloLector.tsx'
import { CajaContexto } from '../molecules/CajaContexto.tsx'
import { DetallePaso } from '../molecules/DetallePaso.tsx'
import { NodoRecorrido } from '../molecules/NodoRecorrido.tsx'
import { AgentesRecorrido } from './AgentesRecorrido.tsx'
import { HerramientasRecorrido } from './HerramientasRecorrido.tsx'
import { partesCentrales, partesHasta, PARTES_CAMBIO } from './lineaCentral.ts'
import { PasoCentral } from './PasoCentral.tsx'
import { leerDetalle, pasosVisibles, type PasoVisible } from './pasosVisibles.ts'
import { pulsosDe } from './pulsosDe.ts'
import { PulsosRecorrido } from './PulsosRecorrido.tsx'
import estilos from './RecorridoPregunta.module.css'

interface Props {
  turno: Turno
  historial: Historial
  usuario: string
  /** Pueden llegar más eventos de este turno, aunque esté en pausa. */
  abierto: boolean
  movimiento: Movimiento
  /** Dentro del turno, justo debajo de la pregunta: no la repite. */
  compacto?: boolean
  /** Para elegir otra pregunta. */
  selector?: ReactNode
}

const textos = TEXTOS.recorrido

const ocurrio = ({ estado }: PasoVisible) => estado === 'hecho' || estado === 'en_curso'

/** Diagrama de lo que pasó con una pregunta. Se monta de nuevo por cada pregunta. */
export function RecorridoPregunta({
  turno,
  historial,
  usuario,
  abierto,
  movimiento,
  compacto = false,
  selector,
}: Props) {
  const id = useId()
  const idDetalle = `${id}detalle`
  const [elegido, setElegido] = useState<string | null>(null)
  /** El detalle tal como estaba al abrirlo: la reproducción no lo cambia. */
  const [anuncio, setAnuncio] = useState('')
  const diagrama = useRef<HTMLDivElement>(null)
  const detalle = useRef<HTMLDivElement>(null)

  const recorrido = useMemo(
    () => armarRecorrido(turno.eventos, herramientasDe, turno.conOrquestador),
    [turno],
  )
  const { animar, pausado, velocidad, desde } = movimiento
  const programa = programar(recorrido, animar ? desde - turno.primerPaso : Infinity)
  const pasos = pasosVisibles(recorrido, usuario, turno, historial, abierto)
  const { pregunta, filtro, contexto, orquestador, opciones, agente } = pasos
  const { usadas, libres, salida, respuesta, siguiente } = pasos
  const eligio = opciones.length > 0
  const detenida = recorrido.bloqueo === 'entrada'

  // Si la herramienta abierta se acaba de usar, su caja cambió de lista: se sigue con la nueva.
  const recienUsada = recorrido.acciones.findIndex(
    ({ evento }) => evento.evento === 'herramienta' && evento.datos.nombre === elegido,
  )
  const claveActual = recienUsada < 0 ? elegido : usadas[recienUsada].clave
  const paso = Object.values(pasos)
    .flat()
    .find((visible) => visible?.clave === claveActual)
  useEffect(() => {
    if (recienUsada < 0 || document.activeElement !== document.body) return
    diagrama.current
      ?.querySelector<HTMLElement>('[aria-expanded="true"]')
      ?.focus({ preventScroll: true })
  }, [recienUsada])

  // Solo cambia cuando la persona abre un paso, así que no mueve la página sola.
  useEffect(() => {
    if (elegido !== null) detalle.current?.scrollIntoView?.({ block: 'nearest' })
  }, [elegido])

  const nodo = (visible: PasoVisible, tramo: number | null, numero?: number) => (
    <NodoRecorrido
      clave={visible.clave}
      titulo={visible.titulo}
      nota={visible.nota}
      motivo={visible.motivo}
      estado={visible.estado}
      realce={visible.realce}
      avatar={visible.avatar}
      apilado={opciones.includes(visible)}
      numero={numero}
      enciende={tramo === null ? undefined : tramo + 1}
      espera={abierto && visible === (agente ?? filtro) && visible.estado === 'en_curso'}
      abierto={visible.clave === claveActual}
      idDetalle={idDetalle}
      onAbrir={() => {
        setElegido(visible.clave)
        setAnuncio(leerDetalle(visible))
      }}
      onCerrar={() => {
        setElegido(null)
        setAnuncio('')
      }}
    >
      {visible.contexto && (
        <CajaContexto historial={historial} cual={visible.contexto} abierto={abierto} />
      )}
    </NodoRecorrido>
  )

  const casillas = usadas.length + libres.length
  const respondida = ocurrio(respuesta) && (agente !== null || eligio || detenida)
  // Desde la columna del agente elegido, la línea vuelve al centro antes de bajar.
  const previas = eligio ? PARTES_CAMBIO : 0
  const partes = partesCentrales(casillas, previas)
  // Lo primero que salió del agente es lo que dibujó su línea.
  const [primera] = recorrido.acciones
  const tramoSalida = primera ? programa.acciones[0] : programa.final
  const salidaAgente: Entrada | undefined =
    tramoSalida === null
      ? undefined
      : { tramo: tramoSalida, partes: primera ? partesHasta(primera.casilla, previas) : partes }

  /** Cajas del centro, una tras otra, desde el tramo en que se llega a la primera. */
  const enSerie = (desde: number | null, ...visibles: (PasoVisible | null)[]) =>
    visibles
      .filter((visible) => visible !== null)
      .map((visible, i) => ({ visible, tramo: desde === null ? null : desde + i }))
  const primeras = detenida
    ? enSerie(programa.final, filtro)
    : enSerie(
        programa.orquestador ?? (eligio ? null : programa.agente),
        filtro,
        contexto,
        orquestador ?? agente,
      )
  const ultimas = detenida
    ? enSerie(programa.final === null ? null : programa.final + 1, respuesta, siguiente)
    : enSerie(programa.final, salida, respuesta, siguiente)

  const herramientas = casillas > 0 && (
    <HerramientasRecorrido
      usadas={usadas.map((v, i) => ({
        clave: v.clave,
        casilla: recorrido.acciones[i].casilla,
        tramo: programa.acciones[i],
        nodo: nodo(v, programa.acciones[i], i + 1),
      }))}
      libres={libres.map((v, i) => ({
        clave: v.clave,
        casilla: recorrido.libres[i].casilla,
        nodo: nodo(v, null),
      }))}
      completo={respondida}
      tramoFinal={programa.final}
      previas={previas}
    />
  )

  const clases = [estilos.recorrido]
  if (turno.conOrquestador || eligio) clases.push(estilos.denso)
  if (compacto) clases.push(estilos.compacto)
  if (pausado) clases.push(estilos.pausado)

  return (
    <section
      className={clases.join(' ')}
      style={
        { '--velocidad': velocidad, '--tramos': Math.max(programa.tramos, 1) } as CSSProperties
      }
      aria-labelledby={`${id}titulo`}
    >
      <div className={estilos.encabezado}>
        <h3 id={`${id}titulo`} className={estilos.titulo}>
          {textos.titulo(turno.numero)}
        </h3>
        {selector}
      </div>
      <div ref={diagrama} className={estilos.diagrama}>
        <ol>
          <li className={estilos.inicio}>
            {nodo(compacto ? pregunta : { ...pregunta, nota: turno.mensaje }, null)}
          </li>
          {primeras.map(({ visible, tramo }) => (
            <li key={visible.clave}>
              <PasoCentral
                activa={ocurrio(visible)}
                entrada={tramo === null ? undefined : { tramo }}
                amplio={visible.contexto !== undefined || visible.motivo !== undefined}
              >
                {nodo(visible, tramo)}
              </PasoCentral>
              {visible === agente && herramientas}
            </li>
          ))}
          {eligio && (
            <li>
              <AgentesRecorrido
                opciones={opciones.map((visible) => ({
                  clave: visible.clave,
                  elegida: visible === agente,
                  nodo: nodo(visible, visible === agente ? programa.agente : null),
                }))}
                tramo={programa.agente}
                sigue={usadas.length > 0 || respondida}
                salida={salidaAgente}
              />
              {herramientas}
            </li>
          )}
          {ultimas.map(({ visible, tramo }, i) => (
            <li key={visible.clave}>
              <PasoCentral
                activa={visible === siguiente ? ocurrio(respuesta) : respondida}
                // La primera flecha termina la línea que baja entre las herramientas.
                continua={i === 0 && (casillas > 0 || eligio)}
                entrada={
                  tramo === null
                    ? undefined
                    : { tramo, ...(i === 0 && { parte: partes - 1, partes }) }
                }
                amplio={visible === siguiente}
              >
                {nodo(visible, tramo)}
              </PasoCentral>
            </li>
          ))}
        </ol>
        <PulsosRecorrido pulsos={pulsosDe(programa, pasos, detenida)} />
      </div>
      {!paso && <p className={estilos.ayuda}>{textos.ayuda}</p>}
      <div ref={detalle} id={idDetalle} className={estilos.detalle}>
        {paso && <DetallePaso titulo={paso.titulo} {...paso.detalle} />}
      </div>
      {/* Siempre está: así se lee lo que cambia dentro. */}
      <SoloLector anuncia>{anuncio}</SoloLector>
    </section>
  )
}
