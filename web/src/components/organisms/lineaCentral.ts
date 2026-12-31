/*
 * La línea central se dibuja por partes de largo parecido, para que vaya junto al pulso: llegar a
 * una fila (el espacio y media caja) son dos, y seguir hasta el borde de la fila es una.
 */
export const PARTES_POR_FILA = 3
export const LARGO_LLEGADA = 2
/** De la columna del agente elegido al centro. */
export const PARTES_CAMBIO = 4

/** Partes hasta el filtro de salida: las `previas`, las filas y la flecha final. */
export const partesCentrales = (casillas: number, previas: number) =>
  previas + Math.ceil(casillas / 2) * PARTES_POR_FILA + 1

/** Ir a una herramienta gasta medio tramo hasta su fila y medio en la rama. */
export const partesHasta = (casilla: number, previas: number) =>
  (previas + Math.floor(casilla / 2) * PARTES_POR_FILA + LARGO_LLEGADA) * 2
