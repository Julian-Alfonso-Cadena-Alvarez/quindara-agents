import { describe, expect, it } from 'vitest'

import { separarCifras } from './cifras.ts'

const cifras = (texto: string) =>
  separarCifras(texto)
    .filter(({ cifra }) => cifra)
    .map(({ texto: t }) => t)

describe('separarCifras', () => {
  it.each([
    ['Debes $ 334.946.', ['$ 334.946']],
    ['Vence el 31 de diciembre de 2026.', ['31 de diciembre de 2026']],
    ['$1.234.567,50 y $ 900', ['$1.234.567,50', '$ 900']],
    ['el 1 de Enero del 2027 y el 5 de marzo', ['1 de Enero del 2027', '5 de marzo']],
    ['$\u00a020.514.560;', ['$\u00a020.514.560']],
    ['El crédito 2 tiene 45 días de mora y 12 de 24 cuotas.', []],
    // Un formato que no se reconoce entero no se resalta a medias.
    ['US$ 5,000.00 y $ 12.34.5', []],
    ['$', []],
    ['', []],
  ])('%j', (texto, esperadas) => {
    expect(cifras(texto)).toEqual(esperadas)
  })

  it('unido es siempre el texto recibido', () => {
    const textos = [
      'Hola\n\n  $ 1.000  y\t31 de diciembre  de 2026 <b>$ 5</b> **$ 6**',
      '$ 1.000$ 2.000 3 de mayo de 20261',
      '😀 $ 1.000.000.000.000.000.000.000',
    ]
    for (const texto of textos) {
      expect(separarCifras(texto).map((t) => t.texto).join('')).toBe(texto)
    }
  })
})
