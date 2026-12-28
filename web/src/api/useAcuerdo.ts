import { useCallback, useEffect, useRef, useState } from 'react'

import type { Acuerdo } from './acuerdo.ts'
import { decidirAcuerdo, verAcuerdo, type Decision } from './asesor.ts'

interface EstadoSolicitud {
  acuerdo: Acuerdo | null
  error: string | null
  ocupado: boolean
}

/** Un acuerdo pedido en esta conversación. Para otro acuerdo, monta otra vez con otra `key`. */
export function useAcuerdo(apiUrl: string, id: number, sessionId: string) {
  const [estado, setEstado] = useState<EstadoSolicitud>({
    acuerdo: null,
    error: null,
    ocupado: true,
  })
  const control = useRef<AbortController | null>(null)

  /** Sin `decision`, solo lo consulta. */
  const pedir = useCallback(
    async (decision?: Decision) => {
      control.current?.abort()
      const { signal } = (control.current = new AbortController())
      try {
        const acuerdo = await (decision
          ? decidirAcuerdo(apiUrl, id, sessionId, decision, signal)
          : verAcuerdo(apiUrl, id, sessionId, signal))
        if (!signal.aborted) setEstado({ acuerdo, error: null, ocupado: false })
      } catch (causa) {
        if (signal.aborted) return
        const error = causa instanceof Error ? causa.message : String(causa)
        setEstado((antes) => ({ ...antes, error, ocupado: false }))
      }
    },
    [apiUrl, id, sessionId],
  )

  useEffect(() => {
    void pedir()
    return () => control.current?.abort()
  }, [pedir])

  const alPedir = (decision?: Decision) => {
    setEstado((antes) => ({ ...antes, error: null, ocupado: true }))
    void pedir(decision)
  }
  return { ...estado, cargar: () => alPedir(), decidir: (decision: Decision) => alPedir(decision) }
}
