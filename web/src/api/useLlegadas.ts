import { useState } from 'react'

/**
 * Posición del primer paso del último lote: los que llegaron en el cambio más reciente.
 * Lo que ya estaba al montar no acaba de llegar. `corrida` cambia al empezar de nuevo.
 */
export function useLlegadas(total: number, corrida: string | number): number {
  const [lote, setLote] = useState({ corrida, desde: total, hasta: total })
  let actual = lote
  if (corrida !== lote.corrida) actual = { corrida, desde: 0, hasta: total }
  else if (total !== lote.hasta) actual = { corrida, desde: lote.hasta, hasta: total }
  if (actual !== lote) setLote(actual)
  return actual.desde
}
