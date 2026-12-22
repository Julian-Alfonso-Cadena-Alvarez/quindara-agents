import { beforeEach, describe, expect, it, vi } from 'vitest'

import { flujoAbierto, sse } from '../pruebas/flujo.ts'
import { ClienteEnVivo } from './clienteEnVivo.ts'

const falso = vi.fn<typeof fetch>()
const nuevo = () => new ClienteEnVivo({ apiUrl: 'http://localhost:8000/', personaId: 2 })
const cuerpo = (llamada = 0) => JSON.parse(String(falso.mock.calls[llamada][1]?.body))
const senal = (llamada = 0) => falso.mock.calls[llamada][1]?.signal

beforeEach(() => {
  falso.mockReset()
  vi.stubGlobal('fetch', falso)
})

describe('ClienteEnVivo', () => {
  it('envía el contrato y publica los eventos aunque lleguen partidos byte a byte', async () => {
    const flujo = flujoAbierto()
    falso.mockResolvedValue(flujo.respuesta)
    const cliente = nuevo()
    cliente.iniciar()
    const envio = cliente.enviar('  ¿Cuánto debo?  ')
    expect(cliente.obtenerEstado().fase).toBe('en_curso')

    const texto =
      sse('agente_activo', { agente: 'estado_cuenta' }) +
      sse('evento_futuro', { x: 1 }) +
      sse('respuesta', { texto: 'Tu próximo pago está al día' })
    for (const byte of new TextEncoder().encode(texto)) flujo.enviarBytes(Uint8Array.of(byte))
    flujo.cerrar()
    await envio

    const { fase, pasos, sessionId } = cliente.obtenerEstado()
    expect(fase).toBe('terminado')
    expect(pasos).toEqual([
      { tipo: 'mensaje_usuario', turno: 0, texto: '¿Cuánto debo?' },
      {
        tipo: 'evento',
        turno: 0,
        evento: { evento: 'agente_activo', datos: { agente: 'estado_cuenta' } },
      },
      {
        tipo: 'evento',
        turno: 0,
        evento: { evento: 'respuesta', datos: { texto: 'Tu próximo pago está al día' } },
      },
    ])
    expect(falso.mock.calls[0][0]).toBe('http://localhost:8000/chat')
    expect(cuerpo()).toEqual({
      session_id: sessionId,
      canal: 'clientes',
      persona_id: 2,
      mensaje: '¿Cuánto debo?',
    })
  })

  it('mantiene la sesión entre turnos y la cambia en cada conversación', async () => {
    falso.mockImplementation(async () => new Response(sse('respuesta', { texto: 'Hola' })))
    const cliente = nuevo()
    cliente.iniciar()
    await cliente.enviar('uno')
    await cliente.enviar('dos')
    cliente.reiniciar()
    expect(cliente.obtenerEstado().pasos).toEqual([])
    await cliente.enviar('tres')
    expect(cuerpo(1).session_id).toBe(cuerpo(0).session_id)
    expect(cuerpo(2).session_id).not.toBe(cuerpo(0).session_id)
  })

  it('termina en sin_cupo sin tratarlo como error', async () => {
    falso.mockResolvedValue(new Response(sse('sin_cupo', { motivo: 'tope_diario' })))
    const cliente = nuevo()
    await cliente.enviar('hola')
    expect(cliente.obtenerEstado()).toMatchObject({ fase: 'terminado', error: null })
  })

  it.each([
    ['API apagada', () => Promise.reject(new TypeError('red')), 'api_apagada'],
    ['HTTP 503', async () => new Response('', { status: 503 }), 'api_apagada'],
    ['HTTP 403', async () => new Response('', { status: 403 }), 'rechazada'],
    ['flujo sin respuesta', async () => new Response(''), 'incompleta'],
    ['JSON inválido', async () => new Response('event: respuesta\ndata: {\n\n'), 'incompleta'],
    ['evento inválido', async () => new Response(sse('respuesta', {})), 'incompleta'],
  ])('queda en error con %s y permite volver a enviar', async (_caso, responder, causa) => {
    falso.mockImplementationOnce(responder)
    const cliente = nuevo()
    await cliente.enviar('hola')
    expect(cliente.obtenerEstado()).toMatchObject({ fase: 'error', error: { causa } })

    falso.mockResolvedValueOnce(new Response(sse('respuesta', { texto: 'Listo' })))
    await cliente.enviar('otra vez')
    expect(cliente.obtenerEstado()).toMatchObject({ fase: 'terminado', error: null })
  })

  it('avisa si la conexión se corta antes de la respuesta', async () => {
    const flujo = flujoAbierto()
    falso.mockResolvedValue(flujo.respuesta)
    const cliente = nuevo()
    const envio = cliente.enviar('hola')
    flujo.enviar(sse('agente_activo', { agente: 'estado_cuenta' }))
    await vi.waitFor(() => expect(cliente.obtenerEstado().pasos).toHaveLength(2))
    flujo.cortar()
    await envio
    expect(cliente.obtenerEstado()).toMatchObject({ fase: 'error', error: { causa: 'incompleta' } })
  })

  it('al abortar cancela la petición e ignora lo que llegue después', async () => {
    const flujo = flujoAbierto()
    falso.mockResolvedValue(flujo.respuesta)
    const control = new AbortController()
    const cliente = nuevo()
    cliente.iniciar(control.signal)
    const envio = cliente.enviar('hola')
    await cliente.enviar('no se envía: ya hay una petición')
    control.abort()
    expect(senal()?.aborted).toBe(true)
    flujo.enviar(sse('respuesta', { texto: 'tarde' }))
    flujo.cerrar()
    await envio
    expect(cliente.obtenerEstado()).toMatchObject({ fase: 'cancelado', error: null })
    expect(cliente.obtenerEstado().pasos).toHaveLength(1)
    await cliente.enviar('tampoco: la página ya se fue')
    expect(falso).toHaveBeenCalledTimes(1)
  })
})
