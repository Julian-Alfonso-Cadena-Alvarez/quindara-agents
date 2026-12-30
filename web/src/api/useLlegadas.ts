import { useState } from 'react'

/**
 * Posición del primer paso del último lote: los que llegaron en el cambio más reciente.
 * Lo que ya estaba al montar, o al cambiar la `vista`, no acaba de llegar. `corrida` cambia al
 * empezar de nuevo.
 */
export function useLlegadas(total: number, corrida: string | number, vista: unknown): number {
  const [lote, setLote] = useState({ corrida, vista, desde: total, hasta: total })
  let actual = lote
  if (corrida !== lote.corrida) actual = { corrida, vista, desde: 0, hasta: total }
  else if (total !== lote.hasta) actual = { corrida, vista, desde: lote.hasta, hasta: total }
  else if (vista !== lote.vista) actual = { ...lote, vista, desde: total }
  if (actual !== lote) setLote(actual)
  return actual.desde
}
