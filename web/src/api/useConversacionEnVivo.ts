import { useEffect, useState, useSyncExternalStore } from 'react'

import type { Acceso } from './acceso.ts'
import { ClienteEnVivo, type EstadoEnVivo } from './clienteEnVivo.ts'
import { prefiereMenosMovimiento } from './preferencias.ts'

/**
 * Conversación en vivo de un personaje; se cancela al desmontar. `apiUrl`, `personaId` y `acceso`
 * son iniciales: para cambiar de personaje, monta otra vez con otra `key`.
 */
export function useConversacionEnVivo(
  apiUrl: string,
  personaId: number,
  acceso: Acceso,
): { estado: EstadoEnVivo; cliente: ClienteEnVivo } {
  const [cliente] = useState(
    () => new ClienteEnVivo({ apiUrl, personaId, ...acceso, escribir: !prefiereMenosMovimiento() }),
  )
  const estado = useSyncExternalStore(cliente.suscribir, cliente.obtenerEstado)

  useEffect(() => {
    const control = new AbortController()
    cliente.iniciar(control.signal)
    return () => control.abort()
  }, [cliente])

  return { estado, cliente }
}
