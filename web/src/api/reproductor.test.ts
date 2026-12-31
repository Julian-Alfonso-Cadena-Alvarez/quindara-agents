import { beforeEach, describe, expect, it, vi } from 'vitest'

import fixture from './__fixtures__/prueba-dos-turnos.json'
import { Reproductor, type OpcionesReproductor } from './reproductor.ts'
import { INTERCAMBIO_MAXIMO_MS, RITMO } from './ritmo.ts'
import { validarGrabacion } from './validacion.ts'

const grabacion = validarGrabacion(fixture)
// Sin tiempo de escritura: estas pruebas miran solo las esperas.
const ritmo = { ...RITMO, antesDeEnviarMs: 0, grupoMs: 0 }
const OPCIONES = { velocidad: 1, esperaMaximaMs: 1000, pausaEntreTurnosMs: 800, ritmo }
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

describe('Reproductor: escritura', () => {
  // La pregunta espera 200 ms; la respuesta uno (dos palabras, un grupo) dura 500.
  const conEscritura = {
    esperaMaximaMs: 100,
    pausaEntreTurnosMs: 100,
    ritmo: { ...RITMO, antesDeEnviarMs: 200, grupoMs: 500 },
  }
  const visibles = (r: Reproductor) => r.obtenerEstado().escribiendo?.escritura.obtenerVisibles()

  /** Un solo turno cuya respuesta, de 12 palabras, sale en cinco grupos: 2500 ms. */
  const LARGA = 'una dos tres cuatro cinco seis siete ocho nueve diez once doce'
  function conLarga() {
    const [turno] = grabacion.turnos
    const eventos = [{ t_ms: 0, evento: 'respuesta', datos: { texto: LARGA } }]
    const unTurno = { ...grabacion, turnos: [{ ...turno, eventos }] } as typeof grabacion
    const reproductor = new Reproductor(unTurno, conEscritura)
    reproductor.iniciar()
    vi.advanceTimersByTime(200)
    expect(reproductor.obtenerEstado().escribiendo?.tipo).toBe('respuesta')
    return reproductor
  }

  it('la pregunta aparece completa y ningún evento llega antes de enviarla', () => {
    const { reproductor, vistos } = crear(conEscritura)
    reproductor.iniciar()
    expect(vistos()).toBe(1)
    expect(reproductor.obtenerEstado().escribiendo?.tipo).toBe('pregunta')
    expect(visibles(reproductor)).toBe('Pregunta uno'.length)
    vi.advanceTimersByTime(190)
    expect(vistos()).toBe(1)
    vi.advanceTimersByTime(20)
    expect(vistos()).toBe(2)
    expect(reproductor.obtenerEstado().escribiendo).toBeNull()
  })

  it('la respuesta cuenta como paso al empezar y el siguiente espera a que termine', () => {
    const { reproductor, vistos } = crear(conEscritura)
    reproductor.iniciar()
    while (vistos() < 5) vi.advanceTimersByTime(1)
    expect(reproductor.obtenerEstado().escribiendo?.tipo).toBe('respuesta')
    expect(visibles(reproductor)).toBe(0)
    vi.advanceTimersByTime(590)
    expect(vistos()).toBe(5)
    expect(reproductor.obtenerEstado().escribiendo).toBeNull()
    vi.advanceTimersByTime(20)
    expect(vistos()).toBe(6)
  })

  it('no avisa por cada grupo: solo a quien pinta el texto', () => {
    const reproductor = conLarga()
    const general = vi.fn()
    const texto = vi.fn()
    reproductor.suscribir(general)
    reproductor.obtenerEstado().escribiendo!.escritura.suscribir(texto)
    vi.advanceTimersByTime(2400)
    expect(general).not.toHaveBeenCalled()
    expect(texto).toHaveBeenCalledTimes(4)
  })

  it('pausa a mitad de una respuesta y sigue desde ahí', () => {
    const reproductor = conLarga()
    vi.advanceTimersByTime(1200)
    const antes = visibles(reproductor)!
    expect(antes).toBeGreaterThan(0)
    expect(antes).toBeLessThan(LARGA.length)
    reproductor.pausar()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(60_000)
    expect(visibles(reproductor)).toBe(antes)
    reproductor.reanudar()
    expect(visibles(reproductor)).toBe(antes)
    vi.advanceTimersByTime(1290)
    expect(reproductor.obtenerEstado().fase).toBe('en_curso')
    vi.advanceTimersByTime(20)
    expect(reproductor.obtenerEstado().fase).toBe('terminado')
  })

  it('la velocidad se aplica a mitad de la escritura', () => {
    const reproductor = conLarga()
    vi.advanceTimersByTime(1300)
    reproductor.cambiarVelocidad(4)
    vi.advanceTimersByTime(290)
    expect(reproductor.obtenerEstado().fase).toBe('en_curso')
    vi.advanceTimersByTime(20)
    expect(reproductor.obtenerEstado().fase).toBe('terminado')
  })

  it('termina solo cuando la última respuesta está completa', () => {
    const unTurno = { ...grabacion, turnos: grabacion.turnos.slice(0, 1) }
    const reproductor = new Reproductor(unTurno, conEscritura)
    reproductor.iniciar()
    while (reproductor.obtenerEstado().pasos.length < 5) vi.advanceTimersByTime(1)
    expect(reproductor.obtenerEstado().fase).toBe('en_curso')
    vi.advanceTimersByTime(510)
    expect(reproductor.obtenerEstado()).toMatchObject({ fase: 'terminado', escribiendo: null })
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each(['saltarAlFinal', 'cancelar'] as const)('%s no deja nada escribiéndose', (accion) => {
    const reproductor = conLarga()
    vi.advanceTimersByTime(300)
    reproductor[accion]()
    expect(reproductor.obtenerEstado().escribiendo).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('reiniciar vuelve a la pregunta y a escribir la respuesta desde el comienzo', () => {
    const reproductor = conLarga()
    vi.advanceTimersByTime(1200)
    reproductor.reiniciar()
    expect(reproductor.obtenerEstado().escribiendo?.tipo).toBe('pregunta')
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(200)
    expect(visibles(reproductor)).toBe(0)
  })

  it('sin escritura el texto sale completo y dura lo mismo', () => {
    const { reproductor, vistos } = crear({ ...conEscritura, escribir: false })
    reproductor.iniciar()
    expect(reproductor.obtenerEstado().escribiendo).toBeNull()
    vi.advanceTimersByTime(190)
    expect(vistos()).toBe(1)
    vi.advanceTimersByTime(20)
    expect(vistos()).toBe(2)
  })

  it('un intercambio nunca pasa del máximo, por largo que sea', () => {
    expect(INTERCAMBIO_MAXIMO_MS).toBe(5560)
    const [turno] = grabacion.turnos
    const [activo, herramienta, , respuesta] = turno.eventos
    const largo = {
      mensaje_usuario: 'palabra '.repeat(200),
      eventos: [
        activo,
        ...Array.from({ length: 12 }, (_, i) => ({ ...herramienta, t_ms: 5000 * (i + 1) })),
        { ...respuesta, t_ms: 90_000, datos: { texto: 'palabra '.repeat(900) } },
      ],
    } as typeof turno
    const reproductor = new Reproductor({ ...grabacion, turnos: [largo] })
    reproductor.iniciar()
    vi.advanceTimersByTime(INTERCAMBIO_MAXIMO_MS + 50)
    expect(reproductor.obtenerEstado().fase).toBe('terminado')
  })
})
