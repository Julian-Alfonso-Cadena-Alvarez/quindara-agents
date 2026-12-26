import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TEXTOS } from '../contenido/textos.ts'
import { despertarApi, entrarConCodigo, prepararApi } from './acceso.ts'

const falso = vi.fn<typeof fetch>()

beforeEach(() => {
  falso.mockReset()
  vi.stubGlobal('fetch', falso)
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

describe('despertarApi', () => {
  it('insiste mientras arranca', async () => {
    falso
      .mockRejectedValueOnce(new TypeError('red'))
      .mockResolvedValueOnce(new Response('', { status: 502 }))
      .mockResolvedValueOnce(Response.json({ modo_en_vivo: 'on' }))
    const modo = despertarApi('http://api', new AbortController().signal)
    await vi.advanceTimersByTimeAsync(6_000)
    await expect(modo).resolves.toBe('on')
    expect(falso).toHaveBeenCalledTimes(3)
  })

  it('se rinde a los tres minutos', async () => {
    falso.mockRejectedValue(new TypeError('red'))
    const modo = despertarApi('http://api', new AbortController().signal)
    await vi.advanceTimersByTimeAsync(181_000)
    await expect(modo).resolves.toBeNull()
  })

  it('deja de insistir si se cancela', async () => {
    falso.mockRejectedValue(new TypeError('red'))
    const control = new AbortController()
    const modo = despertarApi('http://api', control.signal)
    await vi.advanceTimersByTimeAsync(1_000)
    control.abort()
    await expect(modo).resolves.toBeNull()
    expect(falso).toHaveBeenCalledTimes(1)
  })
})

describe('prepararApi', () => {
  it('se une a la espera en curso y no repite mientras siga despierta', async () => {
    falso.mockImplementation(async () => Response.json({ modo_en_vivo: 'on' }))
    const alAbrir = prepararApi('http://uno')
    const alEntrar = prepararApi('http://uno')
    await expect(Promise.all([alAbrir, alEntrar])).resolves.toEqual(['on', 'on'])
    await prepararApi('http://uno')
    expect(falso).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    await prepararApi('http://uno')
    expect(falso).toHaveBeenCalledTimes(2)
  })

  it('vuelve a preguntar si estaba apagada', async () => {
    falso.mockResolvedValueOnce(Response.json({ modo_en_vivo: 'off' }))
    await expect(prepararApi('http://dos')).resolves.toBe('off')
    falso.mockResolvedValueOnce(Response.json({ modo_en_vivo: 'on' }))
    await expect(prepararApi('http://dos')).resolves.toBe('on')
  })
})

it('entrarConCodigo distingue un rechazo de una falla de red', async () => {
  falso.mockResolvedValueOnce(Response.json({ motivo: 'tope_diario' }, { status: 403 }))
  await expect(entrarConCodigo('http://api', 'x')).resolves.toBe('tope_diario')
  falso.mockResolvedValueOnce(Response.json({ detail: [] }, { status: 422 }))
  await expect(entrarConCodigo('http://api', 'x')).resolves.toBe('codigo_invalido')
  falso.mockRejectedValueOnce(new TypeError('red'))
  await expect(entrarConCodigo('http://api', 'x')).resolves.toBeNull()
})

it('todo mensaje de falta de cupo deja claro que es una demo', () => {
  const { motivos } = TEXTOS.sinCupo
  for (const motivo of ['proveedor', 'tope_codigo', 'tope_conversacion', 'tope_diario'] as const) {
    expect(motivos[motivo]).toMatch(/\bdemo\b/)
  }
})
