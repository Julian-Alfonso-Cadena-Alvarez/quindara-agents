import { render } from '@testing-library/react'
import { expect, it } from 'vitest'

import { Avatar } from './Avatar.tsx'

function dibujar(quien: string) {
  const { container } = render(<Avatar quien={quien} />)
  const svg = container.querySelector('svg')!
  const grupo = svg.querySelector('[data-accesorio]')
  return { svg, accesorio: grupo?.getAttribute('data-accesorio'), trazos: grupo?.innerHTML }
}

const BOTS = [
  ['estado_cuenta', 'gafas'],
  ['atencion_cliente', 'diadema'],
  ['cobranza', 'corbatin'],
  ['talento_humano', 'corazon'],
  ['orquestador', 'antenas'],
]

it.each(BOTS)('el bot %s se reconoce sin el color, por su accesorio: %s', (quien, accesorio) => {
  expect(dibujar(quien).accesorio).toBe(accesorio)
})

it('cada accesorio tiene su propio dibujo', () => {
  const dibujos = BOTS.map(([quien]) => dibujar(quien).trazos)
  for (const trazos of dibujos) expect(trazos).toBeTruthy()
  expect(new Set(dibujos).size).toBe(BOTS.length)
})

it('el asesor lleva carné y el cliente no', () => {
  expect(dibujar('asesor').accesorio).toBe('carne')
  expect(dibujar('cliente').accesorio).toBeUndefined()
})

it.each(['agente_nuevo', 'constructor', '__proto__', ''])(
  'un agente que la página no conoce (%j) es un bot sin accesorio',
  (quien) => {
    const { svg, accesorio } = dibujar(quien)
    expect(accesorio).toBeUndefined()
    expect(svg.querySelector('[data-cara="bot"]')).not.toBeNull()
  },
)

it('las personas y el aviso no son bots', () => {
  for (const quien of ['cliente', 'asesor', 'aviso']) {
    expect(dibujar(quien).svg.querySelector('[data-cara="bot"]')).toBeNull()
  }
})

it.each(['cliente', 'asesor', 'aviso', 'orquestador', 'cobranza', 'agente_nuevo'])(
  'es decorativo: %s',
  (quien) => {
    expect(dibujar(quien).svg).toHaveAttribute('aria-hidden', 'true')
  },
)
