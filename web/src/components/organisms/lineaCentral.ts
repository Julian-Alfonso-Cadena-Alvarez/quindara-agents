/*
 * La línea central se dibuja por partes de largo parecido, para que vaya junto al pulso: llegar a
 * una fila (el espacio y media caja) son dos, y seguir hasta el borde de la fila es una.
 */
export const PARTES_POR_FILA = 3
export const LARGO_LLEGADA = 2

/** Partes hasta la respuesta: las filas y la flecha final. */
export const partesCentrales = (casillas: number) => Math.ceil(casillas / 2) * PARTES_POR_FILA + 1
