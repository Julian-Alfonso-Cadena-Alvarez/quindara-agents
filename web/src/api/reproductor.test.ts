import { beforeEach, describe, expect, it, vi } from 'vitest'

import fixture from './__fixtures__/prueba-dos-turnos.json'
import { Reproductor, type OpcionesReproductor } from './reproductor.ts'
import { validarGrabacion } from './validacion.ts'

const grabacion = validarGrabacion(fixture)
const OPCIONES = { velocidad: 1, esperaMaximaMs: 1000, pausaEntreTurnosMs: 800 }
// Esperas: mensaje 0, 0, 400, 1000 (recorta 60000), 500 | mensaje 800, 200, 100 = 3000 ms.
const TOTAL = 8

function crear(opciones: OpcionesReproductor = {}) {
  const reproductor = new Reproductor(grabacion, { ...OPCIONES, ...opciones })
  return { reproductor, vistos: () => reproductor.obtenerEstado().pasos.length }
}

beforeEach(() => {
  vi.useFakeTimers()
})

describe('Reproductor', () => {
  it('emite los pasos en orden y respeta los tiempos', () => {
    const { reproductor, vistos } = crear()
    expect(reproductor.obtenerEstado()).toMatchObject({ fase: 'inactivo', totalPasos: TOTAL })
    reproductor.iniciar()
    expect(vistos()).toBe(2)
    vi.advanceTimersByTime(399)
    expect(vistos()).toBe(2)
    vi.advanceTimersByTime(1)
    expect(vistos()).toBe(3)
    vi.runAllTimers()
    const { fase, pasos } = reproductor.obtenerEstado()
    expect(fase).toBe('terminado')
    expect(pasos.map((p) => (p.tipo === 'evento' ? p.evento.evento : p.texto))).toEqual([
      'Pregunta uno',
      'agente_activo',
      'herramienta',
      'consulta_agente',
      'respuesta',
      'Pregunta dos',
      'pendiente_aprobacion',
      'sin_cupo',
    ])
    expect(pasos.map((p) => p.turno)).toEqual([0, 0, 0, 0, 0, 1, 1, 1])
  })

  it('recorta las esperas largas', () => {
    const { reproductor } = crear()
    reproductor.iniciar()
    vi.advanceTimersByTime(2999)
    expect(reproductor.obtenerEstado().fase).toBe('en_curso')
    vi.advanceTimersByTime(1)
    expect(reproductor.obtenerEstado().fase).toBe('terminado')
  })

  it('aplica la velocidad, también a mitad de una espera', () => {
    const rapido = crear({ velocidad: 2 })
    rapido.reproductor.iniciar()
    vi.advanceTimersByTime(1500)
    expect(rapido.reproductor.obtenerEstado().fase).toBe('terminado')

    const { reproductor, vistos } = crear()
    reproductor.iniciar()
    vi.advanceTimersByTime(200)
    reproductor.cambiarVelocidad(2)
    vi.advanceTimersByTime(99)
    expect(vistos()).toBe(2)
    vi.advanceTimersByTime(1)
    expect(vistos()).toBe(3)
  })

  it('pausa sin temporizadores y reanuda con lo que faltaba', () => {
    const { reproductor, vistos } = crear()
    reproductor.iniciar()
    vi.advanceTimersByTime(300)
    reproductor.pausar()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(10_000)
    expect(vistos()).toBe(2)
    reproductor.reanudar()
    vi.advanceTimersByTime(99)
    expect(vistos()).toBe(2)
    vi.advanceTimersByTime(1)
    expect(vistos()).toBe(3)
  })

  it('cambiar la velocidad en pausa no reanuda', () => {
    const { reproductor } = crear()
    reproductor.iniciar()
    reproductor.pausar()
    reproductor.cambiarVelocidad(4)
    expect(vi.getTimerCount()).toBe(0)
    expect(reproductor.obtenerEstado()).toMatchObject({ fase: 'pausado', velocidad: 4 })
  })

  it('reinicia desde cero, a mitad y al final', () => {
    const { reproductor, vistos } = crear()
    reproductor.iniciar()
    vi.advanceTimersByTime(1400)
    reproductor.reiniciar()
    expect(vistos()).toBe(2)
    expect(vi.getTimerCount()).toBe(1)
    vi.runAllTimers()
    reproductor.reiniciar()
    expect(vistos()).toBe(2)
    vi.advanceTimersByTime(3000)
    expect(vistos()).toBe(TOTAL)
  })

  it('salta al final sin dejar temporizadores', () => {
    const { reproductor, vistos } = crear()
    reproductor.iniciar()
    reproductor.saltarAlFinal()
    expect(vistos()).toBe(TOTAL)
    expect(reproductor.obtenerEstado().fase).toBe('terminado')
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each(['en_curso', 'pausado'])('se cancela con AbortSignal estando %s', (fase) => {
    const { reproductor, vistos } = crear()
    const control = new AbortController()
    reproductor.iniciar(control.signal)
    if (fase === 'pausado') reproductor.pausar()
    expect(reproductor.obtenerEstado().fase).toBe(fase)
    control.abort()
    expect(reproductor.obtenerEstado().fase).toBe('cancelado')
    expect(vi.getTimerCount()).toBe(0)
    reproductor.reanudar()
    reproductor.saltarAlFinal()
    expect(vistos()).toBe(2)
    // La señal ya abortada tampoco permite reiniciar.
    reproductor.reiniciar()
    expect(reproductor.obtenerEstado().fase).toBe('cancelado')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('una señal anterior no cancela una reproducción nueva', () => {
    const { reproductor } = crear()
    const anterior = new AbortController()
    reproductor.iniciar(anterior.signal)
    reproductor.iniciar()
    anterior.abort()
    expect(reproductor.obtenerEstado().fase).toBe('en_curso')
  })

  it('un oyente puede pausar durante el aviso', () => {
    const { reproductor, vistos } = crear()
    reproductor.suscribir(() => {
      if (vistos() === 3) reproductor.pausar()
    })
    reproductor.iniciar()
    vi.advanceTimersByTime(10_000)
    expect(vistos()).toBe(3)
    expect(reproductor.obtenerEstado().fase).toBe('pausado')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('deja de avisar al darse de baja', () => {
    const { reproductor } = crear()
    const oyente = vi.fn()
    const baja = reproductor.suscribir(oyente)
    reproductor.iniciar()
    expect(oyente).toHaveBeenCalledTimes(1)
    baja()
    vi.runAllTimers()
    expect(oyente).toHaveBeenCalledTimes(1)
  })

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rechaza la velocidad %s', (velocidad) => {
    expect(() => crear({ velocidad })).toThrow(RangeError)
    expect(() => crear().reproductor.cambiarVelocidad(velocidad)).toThrow(RangeError)
  })

  it('cuenta cada comienzo y dice si se saltó al final', () => {
    const { reproductor } = crear()
    reproductor.iniciar()
    expect(reproductor.obtenerEstado()).toMatchObject({ corrida: 1, saltada: false })
    reproductor.saltarAlFinal()
    expect(reproductor.obtenerEstado()).toMatchObject({ corrida: 1, saltada: true })
    reproductor.reiniciar()
    expect(reproductor.obtenerEstado()).toMatchObject({ corrida: 2, saltada: false })
  })
})
