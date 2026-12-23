export interface MensajeSse {
  evento: string
  datos: string
}

/**
 * Lector incremental de `text/event-stream`. Recibe los bytes en trozos de cualquier tamaño, aunque
 * corten una línea, un `\r\n` o un carácter UTF-8. Un mensaje sin su línea en blanco final no sale.
 */
export class LectorSse {
  readonly #decodificador = new TextDecoder()
  #pendiente = ''
  #evento = ''
  #datos: string[] = []

  leer(trozo: Uint8Array): MensajeSse[] {
    this.#pendiente += this.#decodificador.decode(trozo, { stream: true })
    // Un `\r` al final puede ser la mitad de un `\r\n`: se espera al siguiente trozo.
    const lineas = this.#pendiente.split(/\r\n|\n|\r(?!$)/)
    this.#pendiente = lineas.pop() ?? ''
    return lineas.flatMap((linea) => this.#procesar(linea))
  }

  #procesar(linea: string): MensajeSse[] {
    if (linea === '') {
      const mensaje = { evento: this.#evento || 'message', datos: this.#datos.join('\n') }
      const hayDatos = this.#datos.length > 0
      this.#evento = ''
      this.#datos = []
      return hayDatos ? [mensaje] : []
    }
    const [campo] = linea.split(':', 1) // vacío en los comentarios (`: ping`)
    const valor = linea.slice(campo.length + 1).replace(/^ /, '')
    if (campo === 'event') this.#evento = valor
    else if (campo === 'data') this.#datos.push(valor)
    return []
  }
}
