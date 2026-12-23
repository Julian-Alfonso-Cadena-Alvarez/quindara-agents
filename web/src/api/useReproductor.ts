import { useEffect, useState, useSyncExternalStore } from 'react'

import { cargarGrabacion } from './carga.ts'
import type { Grabacion } from './grabacion.ts'
import {
  OPCIONES_POR_DEFECTO,
  Reproductor,
  type EstadoReproductor,
  type OpcionesReproductor,
} from './reproductor.ts'

export interface OpcionesUseReproductor extends Omit<OpcionesReproductor, 'ritmo'> {
  /** Empieza a reproducir apenas carga. Por defecto espera a `controles.reanudar()`. */
  autoInicio?: boolean
}

/** Se pueden pasar directo a `onClick`: no dependen de `this`. */
export type ControlesReproductor = Pick<
  Reproductor,
  'pausar' | 'reanudar' | 'reiniciar' | 'saltarAlFinal' | 'cambiarVelocidad'
>

export type ResultadoReproductor =
  | { carga: 'sin_grabacion' }
  | { carga: 'cargando' }
  | { carga: 'error'; error: Error }
  | {
      carga: 'lista'
      grabacion: Grabacion
      estado: EstadoReproductor
      controles: ControlesReproductor
    }

type Cargado = { id: string } & (
  | { error: Error }
  | { grabacion: Grabacion; reproductor: Reproductor }
)

const sinSuscripcion = () => () => {}
const sinEstado = () => null

/**
 * Carga la grabación `id` y la reproduce; con `null` no hace nada (índice vacío).
 * Al cambiar de id o desmontar cancela la descarga y la reproducción. Las opciones son iniciales:
 * cambiarlas vuelve a cargar; para la velocidad en marcha, usa `controles.cambiarVelocidad`.
 */
export function useReproductor(
  id: string | null,
  {
    autoInicio = false,
    velocidad = OPCIONES_POR_DEFECTO.velocidad,
    esperaMaximaMs = OPCIONES_POR_DEFECTO.esperaMaximaMs,
    pausaEntreTurnosMs = OPCIONES_POR_DEFECTO.pausaEntreTurnosMs,
    escribir = OPCIONES_POR_DEFECTO.escribir,
    preguntaInicial = OPCIONES_POR_DEFECTO.preguntaInicial,
  }: OpcionesUseReproductor = {},
): ResultadoReproductor {
  const [cargado, setCargado] = useState<Cargado | null>(null)

  useEffect(() => {
    if (id === null) return
    const control = new AbortController()
    let reproductor: Reproductor | undefined

    async function cargar(idActual: string) {
      try {
        const grabacion = await cargarGrabacion(idActual, control.signal)
        if (control.signal.aborted) return
        reproductor = new Reproductor(grabacion, {
          velocidad,
          esperaMaximaMs,
          pausaEntreTurnosMs,
          escribir,
          preguntaInicial,
        })
        setCargado({ id: idActual, grabacion, reproductor })
        if (autoInicio) reproductor.iniciar()
      } catch (causa) {
        if (control.signal.aborted) return
        const error = causa instanceof Error ? causa : new Error(String(causa))
        setCargado({ id: idActual, error })
      }
    }

    void cargar(id)
    return () => {
      control.abort()
      reproductor?.cancelar()
      setCargado(null)
    }
  }, [id, autoInicio, velocidad, esperaMaximaMs, pausaEntreTurnosMs, escribir, preguntaInicial])

  const actual = cargado !== null && cargado.id === id ? cargado : null
  const reproductor = actual !== null && 'reproductor' in actual ? actual.reproductor : null
  const estado = useSyncExternalStore<EstadoReproductor | null>(
    reproductor?.suscribir ?? sinSuscripcion,
    reproductor?.obtenerEstado ?? sinEstado,
  )

  if (id === null) return { carga: 'sin_grabacion' }
  if (actual === null) return { carga: 'cargando' }
  if ('error' in actual) return { carga: 'error', error: actual.error }
  return {
    carga: 'lista',
    grabacion: actual.grabacion,
    estado: estado ?? actual.reproductor.obtenerEstado(),
    controles: actual.reproductor,
  }
}
