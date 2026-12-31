import { useEffect, useState } from 'react'

import { prefiereMenosMovimiento } from './preferencias.ts'

/**
 * Verdadero mientras algo está presente o todavía sale: lo que se quita de golpe no alcanza a
 * animarse. Con menos movimiento no hay salida que esperar.
 */
export function useSalida(presente: boolean, ms: number): boolean {
  const [montado, setMontado] = useState(presente)
  const inmediato = prefiereMenosMovimiento()
  if (presente && !montado) setMontado(true)
  if (!presente && montado && inmediato) setMontado(false)

  useEffect(() => {
    if (presente || !montado) return
    const espera = setTimeout(() => setMontado(false), ms)
    return () => clearTimeout(espera)
  }, [presente, montado, ms])

  return presente || (montado && !inmediato)
}
