import type { ReactNode } from 'react'

import { TEXTOS } from '../../contenido/textos.ts'
import type { Entrada } from '../atoms/entrada.ts'
import { Flecha } from '../atoms/Flecha.tsx'
import { Linea } from '../atoms/Linea.tsx'
import { LARGO_LLEGADA, partesCentrales, partesHasta, PARTES_POR_FILA } from './lineaCentral.ts'
import estilos from './HerramientasRecorrido.module.css'

interface Casilla {
  clave: string
  casilla: number
  nodo: ReactNode
}

interface Usada extends Casilla {
  /** Tramo del lote en que se dibuja su línea; `null` si ya estaba. */
  tramo: number | null
}

interface Props {
  /** En el orden en que ocurrieron. */
  usadas: readonly Usada[]
  libres: readonly Casilla[]
  /** La línea central ya sigue hasta el filtro de salida. */
  completo: boolean
  tramoFinal: number | null
  /** Partes de la línea que ya recorrió desde el agente antes de llegar aquí. */
  previas: number
}

const filaDe = ({ casilla }: Casilla) => Math.floor(casilla / 2)

/**
 * Dos columnas a los lados de una línea central que baja por el espacio entre ellas, así que
 * nunca cruza una caja. La lista va en el orden real; el lugar de cada caja no cambia.
 */
export function HerramientasRecorrido({ usadas, libres, completo, tramoFinal, previas }: Props) {
  const partesTotal = partesCentrales(usadas.length + libres.length, previas)

  /** Tramo de la línea central junto a una fila: el que llega a ella o el que sigue de largo. */
  const central = (fila: number, llega: boolean) => {
    // La primera acción que pasó por aquí es la que lo dibujó; si no hubo, fue la respuesta.
    const causa = usadas.find((usada) => (llega ? filaDe(usada) >= fila : filaDe(usada) > fila))
    const tramo = causa ? causa.tramo : tramoFinal
    const entrada: Entrada | undefined =
      tramo === null
        ? undefined
        : {
            tramo,
            parte: previas + fila * PARTES_POR_FILA + (llega ? 0 : LARGO_LLEGADA),
            largo: llega ? LARGO_LLEGADA : PARTES_POR_FILA - LARGO_LLEGADA,
            partes: causa ? partesHasta(causa.casilla, previas) : partesTotal,
          }
    return <Linea hacia="abajo" activa={causa !== undefined || completo} entrada={entrada} />
  }

  const celda = (casilla: Casilla, tramo: number | null, usada: boolean) => {
    const fila = filaDe(casilla)
    const izquierda = casilla.casilla % 2 === 0
    return (
      <li
        key={casilla.clave}
        className={izquierda ? estilos.izquierda : estilos.derecha}
        style={{ gridArea: `${fila + 1} / ${izquierda ? 1 : 2}` }}
      >
        {izquierda && (
          <>
            <span className={estilos.llega}>{central(fila, true)}</span>
            <span className={estilos.sigue}>{central(fila, false)}</span>
          </>
        )}
        <span className={estilos.rama}>
          <Flecha
            hacia={izquierda ? 'izquierda' : 'derecha'}
            activa={usada}
            continua
            sinPunta={!usada}
            entrada={tramo === null ? undefined : { tramo, parte: 1, partes: 2 }}
          />
        </span>
        {casilla.nodo}
      </li>
    )
  }

  return (
    <div className={previas > 0 ? `${estilos.herramientas} ${estilos.pegada}` : estilos.herramientas}>
      {usadas.length > 0 && (
        <ol className={estilos.lista} aria-label={TEXTOS.recorrido.usadas}>
          {usadas.map((usada) => celda(usada, usada.tramo, true))}
        </ol>
      )}
      {libres.length > 0 && (
        <ul className={estilos.lista} aria-label={TEXTOS.recorrido.libres}>
          {libres.map((libre) => celda(libre, null, false))}
        </ul>
      )}
    </div>
  )
}
