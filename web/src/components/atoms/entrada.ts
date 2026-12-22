import type { CSSProperties } from 'react'

/** Cuándo se dibuja una línea: en qué tramo del lote y qué parte de él le toca. */
export interface Entrada {
  tramo: number
  parte?: number
  /** Cuántas partes ocupa. */
  largo?: number
  partes?: number
}

/** Pasa la entrada a los estilos, que ponen la duración. Sin entrada, la línea ya está dibujada. */
export function estiloEntrada(entrada: Entrada | undefined): CSSProperties | undefined {
  if (entrada === undefined) return undefined
  const { tramo, parte = 0, largo = 1, partes = 1 } = entrada
  return {
    '--tramo': tramo,
    '--parte': parte,
    '--largo': largo,
    '--partes': partes,
  } as CSSProperties
}
