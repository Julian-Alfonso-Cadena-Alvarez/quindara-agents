import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import fixture from './__fixtures__/prueba-dos-turnos.json'
import { guionPregunta } from './escritura.ts'
import { useReproductor, type OpcionesUseReproductor } from './useReproductor.ts'

function Sonda({ id, ...opciones }: { id: string | null } & OpcionesUseReproductor) {
  const r = useReproductor(id, opciones)
  if (r.carga === 'error') return <p role="alert">{r.error.message}</p>
  if (r.carga !== 'lista') return <p>{r.carga}</p>
  return (
    <>
      <p>
        {r.grabacion.id} {r.estado.fase} {r.estado.pasos.length}/{r.estado.totalPasos}
      </p>
      <button onClick={r.controles.reanudar}>Reproducir</button>
      <button onClick={r.controles.saltarAlFinal}>Saltar</button>
    </>
  )
}

const falso = vi.fn<typeof fetch>()

beforeEach(() => {
  falso.mockReset()
  falso.mockImplementation(async () => Response.json(fixture))
  vi.stubGlobal('fetch', falso)
})

describe('useReproductor', () => {
  it('sin id no pide nada', () => {
    render(<Sonda id={null} />)
    expect(screen.getByText('sin_grabacion')).toBeInTheDocument()
    expect(falso).not.toHaveBeenCalled()
  })

  it('carga, espera al usuario y responde a los controles', async () => {
    const usuario = userEvent.setup()
    render(<Sonda id={fixture.id} />)
    expect(screen.getByText('cargando')).toBeInTheDocument()
    expect(await screen.findByText(/inactivo 0\/8/)).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Reproducir' }))
    expect(screen.getByText(/en_curso 1\/8/)).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Saltar' }))
    expect(screen.getByText(/terminado 8\/8/)).toBeInTheDocument()
  })

  it('muestra un error claro con una grabación inválida', async () => {
    falso.mockImplementation(async () => Response.json({ ...fixture, turnos: 'x' }))
    render(<Sonda id={fixture.id} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('"turnos" debe ser una lista')
  })

  it('al cambiar de id cancela la descarga anterior', async () => {
    const { rerender } = render(<Sonda id="otra" />)
    const signal = falso.mock.calls[0][1]?.signal
    rerender(<Sonda id={fixture.id} />)
    expect(signal?.aborted).toBe(true)
    expect(await screen.findByText(/inactivo/)).toBeInTheDocument()
  })

  it('funciona en StrictMode y no deja temporizadores al desmontar', async () => {
    vi.useFakeTimers()
    const { unmount } = render(
      <StrictMode>
        <Sonda id={fixture.id} autoInicio />
      </StrictMode>,
    )
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(screen.getByText(/en_curso 1\/8/)).toBeInTheDocument()
    const escritura = guionPregunta(fixture.turnos[0].mensaje_usuario).duracionMs
    await act(() => vi.advanceTimersByTimeAsync(escritura + 10))
    expect(screen.getByText(/en_curso 2\/8/)).toBeInTheDocument()
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
