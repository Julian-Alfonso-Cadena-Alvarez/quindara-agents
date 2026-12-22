import { describe, expect, it, vi } from 'vitest'

import fixture from './__fixtures__/prueba-dos-turnos.json'
import { cargarGrabacion, cargarIndice } from './carga.ts'
import { ErrorGrabacion } from './validacion.ts'

function simularFetch(responder: () => Response | Promise<Response>) {
  const falso = vi.fn<typeof fetch>(async () => responder())
  vi.stubGlobal('fetch', falso)
  return falso
}

describe('carga', () => {
  it('usa rutas relativas a BASE_URL', async () => {
    vi.stubEnv('BASE_URL', '/sub/')
    const falso = simularFetch(() => Response.json(fixture))
    await expect(cargarGrabacion(fixture.id)).resolves.toEqual(fixture)
    expect(falso.mock.calls[0][0]).toBe('/sub/recordings/prueba-dos-turnos.json')
  })

  it('tolera el índice vacío', async () => {
    simularFetch(() => Response.json([]))
    await expect(cargarIndice()).resolves.toEqual([])
  })

  it('no pide nada si el id no es seguro', async () => {
    const falso = simularFetch(() => Response.json(fixture))
    await expect(cargarGrabacion('../x')).rejects.toThrow(ErrorGrabacion)
    expect(falso).not.toHaveBeenCalled()
  })

  it.each([
    ['HTTP 404', () => new Response('', { status: 404 }), 'HTTP 404'],
    ['HTML en vez de JSON', () => new Response('<!doctype html>'), 'JSON válido'],
    ['fallo de red', () => Promise.reject(new TypeError('red')), 'conexión'],
    ['id distinto al archivo', () => Response.json({ ...fixture, id: 'otro' }), 'contiene el id'],
  ])('da un error claro con %s', async (_caso, responder, mensaje) => {
    simularFetch(responder)
    const carga = cargarGrabacion(fixture.id)
    await expect(carga).rejects.toThrow(ErrorGrabacion)
    await expect(carga).rejects.toThrow(mensaje)
  })

  it('propaga la cancelación sin convertirla en error de grabación', async () => {
    const control = new AbortController()
    control.abort()
    simularFetch(() => Promise.reject(control.signal.reason))
    await expect(cargarIndice(control.signal)).rejects.toMatchObject({ name: 'AbortError' })
  })
})
