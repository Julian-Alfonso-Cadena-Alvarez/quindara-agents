import { useEffect, useState } from 'react'

import { urlApi } from './clienteEnVivo.ts'
import type { Contexto } from './grabacion.ts'
import { validarContexto } from './validacion.ts'

/**
 * Créditos y pagos de la persona con los datos de hoy. `null` mientras llega o si falla: el chat
 * sirve igual sin la ficha.
 */
export function useFicha(
  apiUrl: string,
  personaId: number,
  codigo: string | null,
): Contexto | null {
  const [ficha, setFicha] = useState<Contexto | null>(null)
  useEffect(() => {
    const control = new AbortController()
    fetch(urlApi(apiUrl, '/ficha'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ persona_id: personaId, ...(codigo && { codigo_acceso: codigo }) }),
      signal: control.signal,
    })
      .then(async (respuesta) => {
        if (respuesta.ok) setFicha(validarContexto(await respuesta.json()))
      })
      .catch(() => {})
    return () => control.abort()
  }, [apiUrl, personaId, codigo])
  return ficha
}
