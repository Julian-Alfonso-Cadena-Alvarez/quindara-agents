import { useSyncExternalStore } from 'react'

import type { Escritura } from './escritor.ts'

/** Caracteres que se ven. Solo el componente que lo usa se pinta de nuevo con cada avance. */
export function useEscritura({ suscribir, obtenerVisibles }: Escritura): number {
  return useSyncExternalStore(suscribir, obtenerVisibles)
}
