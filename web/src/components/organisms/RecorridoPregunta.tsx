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
import { armarRecorrido } from '../../api/recorrido.ts'
import type { Turno } from '../../api/turnos.ts'
import { herramientasDe } from '../../contenido/herramientas.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import type { Entrada } from '../atoms/entrada.ts'
import { Flecha } from '../atoms/Flecha.tsx'
import { DetallePaso } from '../molecules/DetallePaso.tsx'
import { NodoRecorrido } from '../molecules/NodoRecorrido.tsx'
import { AgentesRecorrido } from './AgentesRecorrido.tsx'
import { HerramientasRecorrido } from './HerramientasRecorrido.tsx'
import { partesCentrales, partesHasta, PARTES_CAMBIO } from './lineaCentral.ts'
import { pasosVisibles, type PasoVisible } from './pasosVisibles.ts'
import { PulsosRecorrido, type Pulso } from './PulsosRecorrido.tsx'
import estilos from './RecorridoPregunta.module.css'

interface Props {
  turno: Turno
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
  usuario,
  abierto,
  movimiento,
  compacto = false,
  selector,
}: Props) {
  const id = useId()
  const idDetalle = `${id}detalle`
  const [elegido, setElegido] = useState<string | null>(null)
  const diagrama = useRef<HTMLDivElement>(null)
  const detalle = useRef<HTMLDivElement>(null)

  const recorrido = useMemo(
    () => armarRecorrido(turno.eventos, herramientasDe, turno.conOrquestador),
    [turno],
  )
  const { animar, pausado, velocidad, desde } = movimiento
  const programa = programar(recorrido, animar ? desde - turno.primerPaso : Infinity)
  const { pregunta, filtro, orquestador, opciones, agente, usadas, libres, respuesta } =
    pasosVisibles(recorrido, usuario, turno.mensaje)
  const eligio = opciones.length > 0
  const detenida = recorrido.bloqueo === 'entrada'

  // Si la herramienta abierta se acaba de usar, su caja cambió de lista: se sigue con la nueva.
  const recienUsada = recorrido.acciones.findIndex(
    ({ evento }) => evento.evento === 'herramienta' && evento.datos.nombre === elegido,
  )
  const claveActual = recienUsada < 0 ? elegido : usadas[recienUsada].clave
  const paso = [
    pregunta,
    filtro,
    orquestador,
    agente,
    ...opciones,
    ...usadas,
    ...libres,
    respuesta,
  ].find((visible) => visible?.clave === claveActual)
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
      destacado={visible.destacado || (eligio && visible === agente)}
      numero={numero}
      enciende={tramo === null ? undefined : tramo + 1}
      espera={abierto && visible === (agente ?? filtro) && visible.estado === 'en_curso'}
      abierto={visible.clave === claveActual}
      idDetalle={idDetalle}
      onAbrir={() => setElegido(visible.clave)}
      onCerrar={() => setElegido(null)}
    />
  )

  const pulsos: Pulso[] = []
  if (programa.orquestador !== null) {
    const tramo = programa.orquestador
    pulsos.push({ id: 'orquestador', de: 'pregunta', a: 'orquestador', tramo, tramos: 2 })
  }
  if (programa.agente !== null) {
    const [de, tramos] = eligio ? ['orquestador', 1] : ['pregunta', 2]
    pulsos.push({ id: 'agente', de, a: 'agente', tramo: programa.agente, tramos })
  }
  programa.acciones.forEach((tramo, i) => {
    const { clave } = usadas[i]
    if (tramo !== null) {
      pulsos.push({ id: clave, de: 'agente', a: clave, tramo, tramos: 1, vuelve: true })
    }
  })
  if (programa.final !== null) {
    const [de, tramos] = detenida ? ['pregunta', 2] : [agente ? 'agente' : 'orquestador', 1]
    pulsos.push({ id: 'final', de, a: 'respuesta', tramo: programa.final, tramos })
  }

  const casillas = usadas.length + libres.length
  const respondida = ocurrio(respuesta) && (agente !== null || eligio || detenida)
  // Desde la columna del agente elegido, la línea vuelve al centro antes de bajar.
  const previas = eligio ? PARTES_CAMBIO : 0
  // La flecha final es la última parte de la línea que baja entre las herramientas.
  const partes = partesCentrales(casillas, previas)
  const entradaFinal: Entrada | undefined =
    programa.final === null
      ? undefined
      : { tramo: programa.final + (detenida ? 1 : 0), parte: partes - 1, partes }
  // Lo primero que salió del agente es lo que dibujó su línea.
  const [primera] = recorrido.acciones
  const tramoSalida = primera ? programa.acciones[0] : programa.final
  const salida: Entrada | undefined =
    tramoSalida === null
      ? undefined
      : { tramo: tramoSalida, partes: primera ? partesHasta(primera.casilla, previas) : partes }

  const tramoFiltro =
    programa.orquestador ?? (detenida ? programa.final : eligio ? null : programa.agente)
  const tras = tramoFiltro === null ? null : tramoFiltro + 1
  const fijos = [{ visible: filtro, tramo: tramoFiltro }]
  if (orquestador) fijos.push({ visible: orquestador, tramo: tras })
  else if (agente) fijos.push({ visible: agente, tramo: tras })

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
          <li className={estilos.paso}>
            {nodo(compacto ? pregunta : { ...pregunta, nota: turno.mensaje }, null)}
          </li>
          {fijos.map(({ visible, tramo }) => (
            <li key={visible.clave}>
              <div className={estilos.flecha}>
                <Flecha
                  hacia="abajo"
                  activa={ocurrio(visible)}
                  entrada={tramo === null ? undefined : { tramo }}
                />
              </div>
              <div className={visible.motivo ? undefined : estilos.paso}>{nodo(visible, tramo)}</div>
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
                salida={salida}
              />
              {herramientas}
            </li>
          )}
          <li>
            <div className={estilos.flecha}>
              <Flecha
                hacia="abajo"
                activa={respondida}
                continua={casillas > 0 || eligio}
                entrada={entradaFinal}
              />
            </div>
            <div className={estilos.paso}>{nodo(respuesta, detenida && programa.final !== null ? programa.final + 1 : programa.final)}</div>
          </li>
        </ol>
        <PulsosRecorrido pulsos={pulsos} />
      </div>
      {!paso && <p className={estilos.ayuda}>{textos.ayuda}</p>}
      {/* Se lee al abrir un paso: nunca cambia por la reproducción. */}
      <div ref={detalle} id={idDetalle} className={estilos.detalle} aria-live="polite">
        {paso && <DetallePaso titulo={paso.titulo} {...paso.detalle} />}
      </div>
    </section>
  )
}
