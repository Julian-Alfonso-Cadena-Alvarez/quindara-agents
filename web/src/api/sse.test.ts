import { describe, expect, it } from 'vitest'

import { LectorSse } from './sse.ts'

const bytes = (texto: string) => new TextEncoder().encode(texto)

describe('LectorSse', () => {
  it.each(['\n', '\r\n', '\r'])('lee igual con cortes en cualquier byte (fin de línea %j)', (fin) => {
    const flujo = bytes(
      [': ping', 'event: respuesta', 'data: {"texto":"próximo año 💰"}', '', 'data: a', 'data:b', '', 'x'].join(
        fin,
      ),
    )
    const esperado = [
      { evento: 'respuesta', datos: '{"texto":"próximo año 💰"}' },
      { evento: 'message', datos: 'a\nb' },
    ]
    for (let corte = 0; corte <= flujo.length; corte++) {
      const lector = new LectorSse()
      expect([
        ...lector.leer(flujo.slice(0, corte)),
        ...lector.leer(flujo.slice(corte)),
      ]).toEqual(esperado)
    }
    const lector = new LectorSse()
    expect([...flujo].flatMap((byte) => lector.leer(Uint8Array.of(byte)))).toEqual(esperado)
  })

  it('no entrega un mensaje sin su línea en blanco', () => {
    expect(new LectorSse().leer(bytes('event: respuesta\ndata: {}\n'))).toEqual([])
  })
})
