import type { CSSProperties, ReactNode } from 'react'

import { TEXTOS } from '../../contenido/textos.ts'
import type { Entrada } from '../atoms/entrada.ts'
import { Flecha } from '../atoms/Flecha.tsx'
import { Linea } from '../atoms/Linea.tsx'
import { PARTES_CAMBIO } from './lineaCentral.ts'
import estilos from './AgentesRecorrido.module.css'

interface Opcion {
  clave: string
  elegida: boolean
  nodo: ReactNode
}

interface Props {
  opciones: readonly Opcion[]
  /** Tramo del lote en que se llega al elegido; `null` si ya estaba. */
  tramo: number | null
  /** El camino ya siguió después de esta fila. */
  sigue: boolean
  /** Cuándo se dibuja la línea que sale de aquí. */
  salida?: Entrada
}

/** Partes de un tramo: bajar del orquestador, ir hasta la columna y entrar a la caja. */
const BAJAR = 1
const CRUZAR = 8
const ENTRAR = 1

/**
 * Los agentes que podía elegir el orquestador, uno al lado del otro. La línea va al elegido y vuelve
 * al centro; si no eligió ninguno, pasa entre ellos y sigue de largo.
 */
export function AgentesRecorrido({ opciones, tramo, sigue, salida }: Props) {
  const elegida = opciones.findIndex((opcion) => opcion.elegida)
  /** Centro de una columna, de 0 a 1. */
  const lugar = (i: number) => (i + 0.5) / opciones.length
  const estilo = (i: number) => ({ '--lugar': lugar(i) }) as CSSProperties
  const ladoDe = (i: number) => (lugar(i) < 0.5 ? estilos.izquierda : estilos.derecha)

  const entrada = (parte: number, largo: number): Entrada | undefined =>
    tramo === null ? undefined : { tramo, parte, largo, partes: BAJAR + CRUZAR + ENTRAR }
  const regreso = (parte: number, largo: number): Entrada | undefined =>
    salida && { ...salida, parte, largo }

  return (
    <div
      className={opciones.length > 2 ? `${estilos.agentes} ${estilos.juntos}` : estilos.agentes}
      style={{ '--columnas': opciones.length } as CSSProperties}
    >
      <span className={estilos.tallo}>
        <Linea hacia="abajo" activa={elegida >= 0} entrada={entrada(0, BAJAR)} />
      </span>
      <ul className={estilos.lista} aria-label={TEXTOS.recorrido.opciones}>
        {opciones.map((opcion, i) => (
          <li
            key={opcion.clave}
            className={opcion.elegida ? estilos.elegida : undefined}
            style={estilo(i)}
          >
            {lugar(i) !== 0.5 && (
              <span className={`${estilos.brazo} ${ladoDe(i)}`}>
                <Linea
                  hacia={lugar(i) < 0.5 ? 'izquierda' : 'derecha'}
                  activa={opcion.elegida}
                  entrada={opcion.elegida ? entrada(BAJAR, CRUZAR) : undefined}
                />
              </span>
            )}
            <span className={estilos.caida}>
              <Flecha
                hacia="abajo"
                activa={opcion.elegida}
                continua
                sinPunta={!opcion.elegida}
                entrada={opcion.elegida ? entrada(BAJAR + CRUZAR, ENTRAR) : undefined}
              />
            </span>
            {opcion.nodo}
          </li>
        ))}
      </ul>
      {elegida < 0 ? (
        <span className={estilos.directa}>
          <Linea hacia="abajo" activa={sigue} entrada={salida && { ...salida, largo: PARTES_CAMBIO }} />
        </span>
      ) : (
        <div className={estilos.regreso} style={estilo(elegida)}>
          <span className={estilos.sale}>
            <Linea hacia="abajo" activa={sigue} entrada={regreso(0, 0.5)} />
          </span>
          {lugar(elegida) !== 0.5 && (
            <span className={`${estilos.brazo} ${ladoDe(elegida)}`}>
              <Linea
                hacia={lugar(elegida) < 0.5 ? 'derecha' : 'izquierda'}
                activa={sigue}
                entrada={regreso(0.5, PARTES_CAMBIO - 0.5)}
              />
            </span>
          )}
        </div>
      )}
    </div>
  )
}
