import { useEffect, useState } from 'react'

import { cargarGrabacion } from './carga.ts'
import type { Grabacion, ResumenGrabacion } from './grabacion.ts'

/** Por id. Sin entrada: todavía carga. `null`: no se pudo leer. */
export type Archivos = Readonly<Record<string, Grabacion | null>>

const VACIO: Archivos = {}

/** Descarga los archivos completos del índice; que uno falle no afecta a los demás. */
export function useGrabaciones(resumenes: readonly ResumenGrabacion[]): Archivos {
  const [archivos, setArchivos] = useState(VACIO)

  useEffect(() => {
    const control = new AbortController()
    for (const { id } of resumenes) {
      const guardar = (grabacion: Grabacion | null) => {
        if (!control.signal.aborted) setArchivos((previos) => ({ ...previos, [id]: grabacion }))
      }
      cargarGrabacion(id, control.signal).then(guardar, () => guardar(null))
    }
    return () => control.abort()
  }, [resumenes])

  return archivos
}
