export interface Trozo {
  texto: string
  /** Es un monto o una fecha. */
  cifra: boolean
}

const MESES =
  'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre'
const ESPACIO = '[ \\u00a0\\u202f]'
/** Con puntos de miles o sin ellos; el tope de dígitos evita que un número absurdo desborde. */
const MONTO = `\\$${ESPACIO}?(?:\\d{1,3}(?:\\.\\d{3}){1,5}|\\d{1,15})(?:,\\d{1,2})?(?!\\d)(?![.,]\\d)`
const FECHA = `(?<![\\d.,])\\d{1,2}${ESPACIO}de${ESPACIO}(?:${MESES})(?![\\p{L}\\d])(?:${ESPACIO}del?${ESPACIO}\\d{4}(?!\\d))?`
const CIFRAS = new RegExp(`(${MONTO}|${FECHA})`, 'giu')

/** Separa los montos y las fechas del resto. Los trozos unidos son siempre el texto recibido. */
export function separarCifras(texto: string): Trozo[] {
  // Con un solo grupo, `split` alterna lo que está fuera (par) y lo encontrado (impar).
  return texto
    .split(CIFRAS)
    .map((trozo, i) => ({ texto: trozo, cifra: i % 2 === 1 }))
    .filter((trozo) => trozo.texto !== '')
}
