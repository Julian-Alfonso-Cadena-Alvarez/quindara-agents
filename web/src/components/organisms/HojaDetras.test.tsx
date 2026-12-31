import { act, createEvent, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode, useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SALIDA_MS } from '../../api/ritmo.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { HojaDetras } from './HojaDetras.tsx'

const onCerrar = vi.fn()
const dentro = vi.fn()
beforeEach(() => {
  onCerrar.mockClear()
  dentro.mockClear()
})

/** Como la conversación: al cerrar ya no hay nada que mostrar. */
function ConBoton() {
  const [elegida, setElegida] = useState<string | null>(null)
  return (
    <>
      <button type="button" onClick={() => setElegida('Lo consultado')}>
        Abrir
      </button>
      <HojaDetras
        abierta={elegida !== null}
        onCerrar={() => {
          onCerrar()
          setElegida(null)
        }}
      >
        {elegida && (
          <button type="button" onKeyDown={dentro}>
            {elegida}
          </button>
        )}
      </HojaDetras>
    </>
  )
}

const hoja = () => screen.getByRole<HTMLDialogElement>('dialog', { name: TEXTOS.detras.panel })
const buscarHoja = () => screen.queryByRole('dialog')
const abrir = () => act(() => screen.getByRole('button', { name: 'Abrir' }).click())
const cerrar = () => act(() => screen.getByRole('button', { name: TEXTOS.detras.cerrar }).click())
const pasan = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
/** Escape, o el gesto de volver: el navegador pide permiso para cerrar. */
function pedirCierre() {
  const pedido = createEvent('cancel', hoja(), { cancelable: true })
  fireEvent(hoja(), pedido)
  return pedido
}

it('abre como diálogo modal con nombre', () => {
  const modal = vi.spyOn(HTMLDialogElement.prototype, 'showModal')
  render(<ConBoton />)
  expect(buscarHoja()).toBeNull()
  abrir()
  expect(hoja()).toHaveTextContent('Lo consultado')
  expect(modal).toHaveBeenCalledTimes(1)
})

describe('cierra', () => {
  it('con el botón, con Escape y tocando el velo, pero no al tocar su contenido', async () => {
    render(
      <HojaDetras abierta onCerrar={onCerrar}>
        <p>Lo consultado</p>
      </HojaDetras>,
    )
    await userEvent.click(screen.getByText('Lo consultado'))
    expect(onCerrar).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: TEXTOS.detras.cerrar }))
    expect(onCerrar).toHaveBeenCalledTimes(1)
    // Se previene: si no, desaparecería sin bajar.
    expect(pedirCierre().defaultPrevented).toBe(true)
    expect(onCerrar).toHaveBeenCalledTimes(2)
    // El velo es del propio diálogo.
    await userEvent.click(hoja())
    expect(onCerrar).toHaveBeenCalledTimes(3)
  })

  it('no al soltar en el velo un texto que se seleccionaba', async () => {
    render(
      <HojaDetras abierta onCerrar={onCerrar}>
        <p>Lo consultado</p>
      </HojaDetras>,
    )
    // El navegador le da ese clic a lo que contiene los dos puntos: el diálogo.
    fireEvent.pointerDown(screen.getByText('Lo consultado'))
    fireEvent.click(hoja())
    expect(onCerrar).not.toHaveBeenCalled()
  })

  it('si el navegador la cierra sin pedir permiso, se puede volver a abrir', async () => {
    render(<ConBoton />)
    abrir()
    await act(async () => hoja().close())
    expect(onCerrar).toHaveBeenCalledTimes(1)
    abrir()
    expect(hoja()).toHaveTextContent('Lo consultado')
  })
})

it('al cerrar conserva lo que mostraba hasta que termina de bajar', async () => {
  vi.useFakeTimers()
  render(<ConBoton />)
  screen.getByRole('button', { name: 'Abrir' }).focus()
  abrir()
  cerrar()
  await pasan(SALIDA_MS.hoja - 1)
  expect(hoja()).toHaveTextContent('Lo consultado')
  await pasan(1)
  expect(buscarHoja()).toBeNull()
  expect(screen.getByRole('button', { name: 'Abrir' })).toHaveFocus()
  expect(onCerrar).toHaveBeenCalledTimes(1)
})

it('si se vuelve a abrir mientras baja, se queda abierta', async () => {
  vi.useFakeTimers()
  const modal = vi.spyOn(HTMLDialogElement.prototype, 'showModal')
  modal.mockClear()
  render(<ConBoton />)
  abrir()
  const abierta = hoja()
  cerrar()
  expect(abierta.className).toMatch(/baja/)
  await pasan(SALIDA_MS.hoja - 100)
  abrir()
  expect(abierta.className).not.toMatch(/baja/)
  await pasan(SALIDA_MS.hoja * 2)
  // Es la misma, sin cerrarse ni abrirse otra vez.
  expect(hoja()).toBe(abierta)
  expect(abierta.open).toBe(true)
  expect(modal).toHaveBeenCalledTimes(1)
  cerrar()
  await pasan(SALIDA_MS.hoja)
  expect(buscarHoja()).toBeNull()
})

it('Escape no llega a lo que tiene dentro, que cambiaría mientras baja', async () => {
  render(<ConBoton />)
  abrir()
  screen.getByRole('button', { name: 'Lo consultado' }).focus()
  await userEvent.keyboard('{Escape}')
  expect(dentro).not.toHaveBeenCalled()
  await userEvent.keyboard('a')
  expect(dentro).toHaveBeenCalledTimes(1)
})

it('con menos movimiento cierra de una vez', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  render(<ConBoton />)
  abrir()
  cerrar()
  expect(buscarHoja()).toBeNull()
})

it('en StrictMode, montarla dos veces no la cierra', async () => {
  render(
    <StrictMode>
      <ConBoton />
    </StrictMode>,
  )
  await act(async () => screen.getByRole('button', { name: 'Abrir' }).click())
  expect(hoja()).toBeInTheDocument()
  expect(onCerrar).not.toHaveBeenCalled()
})

it('si desaparece abierta no avisa que se cerró', async () => {
  const { unmount } = render(
    <HojaDetras abierta onCerrar={onCerrar}>
      Lo consultado
    </HojaDetras>,
  )
  const abierta = hoja()
  await act(async () => unmount())
  expect(abierta.open).toBe(false)
  expect(onCerrar).not.toHaveBeenCalled()
})
