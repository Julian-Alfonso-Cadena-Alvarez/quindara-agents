/** Texto SSE de un evento del contrato. */
export function sse(evento: string, datos: object): string {
  return `event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`
}

/** Respuesta SSE que la prueba alimenta a mano. */
export function flujoAbierto() {
  let control!: ReadableStreamDefaultController<Uint8Array>
  const cuerpo = new ReadableStream<Uint8Array>({
    start: (c) => {
      control = c
    },
  })
  return {
    respuesta: new Response(cuerpo, { headers: { 'Content-Type': 'text/event-stream' } }),
    enviar: (texto: string) => control.enqueue(new TextEncoder().encode(texto)),
    enviarBytes: (bytes: Uint8Array) => control.enqueue(bytes),
    cerrar: () => control.close(),
    cortar: () => control.error(new TypeError('conexión cortada')),
  }
}
