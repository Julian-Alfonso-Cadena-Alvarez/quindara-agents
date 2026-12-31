import { render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import type { Turno } from './turnos.ts'
import { useAcompanar } from './useAcompanar.ts'

const turno = (pasos: number): Turno => ({
  numero: 2,
  mensaje: 'Pregunta',
  agente: 'cobranza',
  cambiaAgente: false,
  conOrquestador: false,
  eventos: Array.from({ length: pasos }, () => ({
    t_ms: 0,
    evento: 'agente_activo',
    datos: { agente: 'cobranza' },
  })),
  primerPaso: 0,
  chat: [],
})

/** Un panel de 500 px. `pasos`: dónde termina cada uno, y si está en lo que sale. */
function Panel({ de, pasos }: { de: Turno; pasos: { abajo: number; sale?: boolean }[] }) {
  const { panel } = useAcompanar(de, true)
  return (
    <aside ref={panel}>
      {pasos.map(({ abajo, sale }) => (
        <div key={abajo} inert={sale}>
          <p data-paso="agente" data-abajo={abajo} />
        </div>
      ))}
    </aside>
  )
}

beforeEach(() => {
  const medida = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
  medida.mockImplementation(function (this: HTMLElement) {
    return new DOMRect(0, 0, 0, Number(this.dataset.abajo ?? 500))
  })
  return () => medida.mockRestore()
})

it.each([
  ['sigue al último paso', [{ abajo: 620 }], 120],
  ['no mide el panel que está saliendo', [{ abajo: 900, sale: true }], 0],
  ['ni cuando ya está el que entra', [{ abajo: 620 }, { abajo: 900, sale: true }], 120],
])('%s', (_, pasos, esperado) => {
  const { rerender } = render(<Panel de={turno(0)} pasos={pasos} />)
  rerender(<Panel de={turno(1)} pasos={pasos} />)
  expect(screen.getByRole('complementary').scrollTop).toBe(esperado)
})
