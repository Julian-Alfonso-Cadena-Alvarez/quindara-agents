import { useSyncExternalStore } from 'react'

/** El mismo corte de los estilos: desde aquí el recorrido cabe al lado del chat. */
const CONSULTA = '(min-width: 60rem)'

function suscribir(oyente: () => void): () => void {
  const medios = window.matchMedia?.(CONSULTA)
  medios?.addEventListener('change', oyente)
  return () => medios?.removeEventListener('change', oyente)
}

const leer = () => window.matchMedia?.(CONSULTA).matches ?? false

export function usePantallaAncha(): boolean {
  return useSyncExternalStore(suscribir, leer)
}
