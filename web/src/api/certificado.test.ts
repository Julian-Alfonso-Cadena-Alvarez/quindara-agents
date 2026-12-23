import { describe, expect, it, vi } from 'vitest'

import { creditoDelCertificado, descargarCertificado } from './certificado.ts'

const evento = {
  agente: 'estado_cuenta',
  nombre: 'generar_certificado_pdf',
  argumentos_sin_pii: { credito_id: 7 },
  resultado_resumido: 'Certificado listo para descargar',
}

describe('certificado', () => {
  it('solo reconoce un certificado que sí se generó', () => {
    expect(creditoDelCertificado(evento)).toBe(7)
    expect(creditoDelCertificado({ ...evento, nombre: 'consultar_pagos' })).toBeNull()
    expect(creditoDelCertificado({ ...evento, argumentos_sin_pii: {} })).toBeNull()
    expect(
      creditoDelCertificado({ ...evento, resultado_resumido: 'Crédito no encontrado' }),
    ).toBeNull()
  })

  it('manda la sesión en la cabecera y guarda el archivo', async () => {
    const falso = vi.fn<typeof fetch>(async () => new Response('%PDF'))
    vi.stubGlobal('fetch', falso)
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await descargarCertificado('http://localhost:8000', 7, 'sesion-1')
    expect(falso.mock.calls[0][0]).toBe('http://localhost:8000/certificados/7')
    expect(falso.mock.calls[0][1]?.headers).toEqual({ 'X-Session-Id': 'sesion-1' })
    expect(clic).toHaveBeenCalledOnce()
    clic.mockRestore()
  })

  it('da un error claro si la API lo niega', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
    await expect(descargarCertificado('http://x', 7, 's')).rejects.toThrow('HTTP 404')
  })
})
