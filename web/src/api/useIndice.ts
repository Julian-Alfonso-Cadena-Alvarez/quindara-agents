import { useEffect, useState } from 'react'

import { cargarIndice } from './carga.ts'
import type { ResumenGrabacion } from './grabacion.ts'

export type EstadoIndice =
  | { carga: 'cargando' }
  | { carga: 'error'; error: Error }
  | { carga: 'lista'; grabaciones: ResumenGrabacion[] }

/** Carga la lista de grabaciones al montar; `reintentar` la vuelve a pedir. */
export function useIndice(): { indice: EstadoIndice; reintentar: () => void } {
  const [indice, setIndice] = useState<EstadoIndice>({ carga: 'cargando' })
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    const control = new AbortController()
    cargarIndice(control.signal).then(
      (grabaciones) => {
        if (!control.signal.aborted) setIndice({ carga: 'lista', grabaciones })
      },
      (causa: unknown) => {
        if (control.signal.aborted) return
        const error = causa instanceof Error ? causa : new Error(String(causa))
        setIndice({ carga: 'error', error })
      },
    )
    return () => control.abort()
  }, [intento])

  const reintentar = () => {
    setIndice({ carga: 'cargando' })
    setIntento((n) => n + 1)
  }
  return { indice, reintentar }
}
