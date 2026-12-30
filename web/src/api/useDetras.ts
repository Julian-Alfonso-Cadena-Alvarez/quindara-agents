import { useState } from 'react'

import type { Turno } from './turnos.ts'

interface Eleccion {
  numero: number
  corrida: string | number
  /** Los que había al elegir: en ancho, la elección vale hasta que llegue otro. */
  pasos: number
}

/** Pasos de la conversación hasta el último turno, incluido. */
export const contarPasos = (ultimo: Turno | undefined): number =>
  ultimo ? ultimo.primerPaso + ultimo.eventos.length : 0

/**
 * De qué pregunta se ve el detrás. En pantallas anchas, el de la última, o el que la persona elija
 * mientras no avance la conversación; en angostas, solo el que abra, hasta que lo cierre.
 * `corrida` cambia al empezar de nuevo.
 */
export function useDetras(turnos: readonly Turno[], ancha: boolean, corrida: string | number) {
  const ultimo = turnos.at(-1)
  const pasos = contarPasos(ultimo)
  const [eleccion, setEleccion] = useState<Eleccion | null>(null)
  let actual = eleccion
  if (actual?.corrida !== corrida) actual = null
  // En angosto se renueva: al ensancharse la ventana sigue a la vista lo que se leía.
  else if (pasos > actual.pasos) actual = ancha ? null : { ...actual, pasos }
  if (actual !== eleccion) setEleccion(actual)
  return {
    visible: actual?.numero ?? (ancha ? (ultimo?.numero ?? null) : null),
    elegido: actual !== null,
    elegir: (numero: number) => setEleccion({ numero, corrida, pasos }),
    cerrar: () => setEleccion(null),
  }
}
