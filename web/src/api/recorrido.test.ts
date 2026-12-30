import { describe, expect, it } from 'vitest'

import { activo, consulta, herramienta, respuesta, ruta, sinCupo } from '../pruebas/eventos.ts'
import { programar } from './animacion.ts'
import type { EventoAgente } from './eventos.ts'
import { armarRecorrido } from './recorrido.ts'

const armar = (...eventos: EventoAgente[]) =>
  armarRecorrido(eventos, (agente) => (agente === 'estado_cuenta' ? ['a', 'b', 'c'] : []))

const final = (datos: { bloqueo?: 'entrada' | 'salida'; fallo?: true }): EventoAgente => ({
  evento: 'respuesta',
  datos: { texto: 'Texto fijo', ...datos },
})

describe('armarRecorrido', () => {
  it('no da por hecho lo que todavía no consta', () => {
    expect(armar()).toMatchObject({ filtro: 'pendiente', agente: { estado: 'pendiente' } })
    // `agente_activo` sale antes de que corra el filtro.
    expect(armar(activo())).toMatchObject({ filtro: 'en_curso', agente: { estado: 'en_curso' } })
    expect(armar(activo(), herramienta('a'))).toMatchObject({
      filtro: 'hecho',
      agente: { estado: 'en_curso' },
      final: null,
    })
    expect(armar(activo(), respuesta)).toMatchObject({
      filtro: 'hecho',
      agente: { estado: 'hecho' },
      acciones: [],
    })
  })

  it('no inventa filtro ni agente si el turno termina sin ellos', () => {
    for (const final of [respuesta, sinCupo]) {
      expect(armar(final)).toMatchObject({
        filtro: 'sin_dato',
        agente: { codigo: null, estado: 'sin_dato' },
        libres: [],
      })
    }
  })

  it('cada herramienta se enciende en su lugar, en el orden real', () => {
    const { acciones, libres } = armar(activo(), herramienta('c'), herramienta('a'))
    expect(acciones.map((a) => a.casilla)).toEqual([2, 0])
    expect(libres).toEqual([{ nombre: 'b', casilla: 1 }])
  })

  it('las repetidas, las desconocidas y las consultas van en casillas nuevas', () => {
    const { acciones, libres } = armar(
      activo(),
      herramienta('a'),
      herramienta('a'),
      herramienta('otra'),
      consulta,
      activo('cobranza'),
      activo('cobranza'),
      herramienta('a'),
    )
    expect(acciones.map((a) => a.casilla)).toEqual([0, 3, 4, 5, 6, 7])
    expect(libres.map((l) => l.nombre)).toEqual(['b', 'c'])
  })

  it('sin `agente_activo` toma el agente de lo que hizo', () => {
    expect(armar(consulta).agente).toEqual({
      codigo: 'estado_cuenta',
      estado: 'en_curso',
      indice: null,
    })
  })
})

describe('filtro de salida', () => {
  it.each<[string, EventoAgente[], string]>([
    ['sin terminar', [ruta('estado_cuenta'), activo()], 'pendiente'],
    ['respuesta de un agente', [ruta('estado_cuenta'), activo(), respuesta], 'hecho'],
    ['detuvo el texto', [ruta('estado_cuenta'), activo(), final({ bloqueo: 'salida' })], 'hecho'],
    ['el de entrada la detuvo antes', [final({ bloqueo: 'entrada' })], 'omitida'],
    ['fallo con agente', [ruta('estado_cuenta'), activo(), final({ fallo: true })], 'omitida'],
    ['fallo sin agente', [respuesta], 'omitida'],
    ['sin cupo', [ruta('estado_cuenta'), activo(), sinCupo], 'omitida'],
    ['nadie atiende el tema: texto fijo', [ruta(null), respuesta], 'omitida'],
  ])('%s', (_, eventos, salida) => {
    expect(armar(...eventos).salida).toBe(salida)
  })
})

describe('con orquestador', () => {
  it('su decisión da por hecho el filtro y ya dice quién atiende', () => {
    expect(armar(ruta('estado_cuenta'))).toMatchObject({
      filtro: 'hecho',
      orquestador: { decision: { elegido: 'estado_cuenta' }, indice: 0 },
      agente: { codigo: 'estado_cuenta', estado: 'en_curso', indice: 0 },
      acciones: [],
    })
    expect(armar(ruta('estado_cuenta'), activo(), herramienta('b')).acciones).toHaveLength(1)
  })

  it('sin elegido no hay agente ni herramientas', () => {
    expect(armar(ruta(null), respuesta)).toMatchObject({
      filtro: 'hecho',
      agente: { codigo: null },
      libres: [],
    })
  })

  it('dice qué filtro detuvo el turno', () => {
    const bloqueada = (bloqueo: 'entrada' | 'salida') => final({ bloqueo })
    expect(armar(bloqueada('entrada'))).toMatchObject({
      filtro: 'hecho',
      bloqueo: 'entrada',
      orquestador: null,
      agente: { codigo: null },
    })
    expect(armar(ruta('estado_cuenta'), bloqueada('salida')).bloqueo).toBe('salida')
    expect(armar(respuesta).bloqueo).toBeNull()
  })

  it('se espera desde el comienzo, pero no aparece si el turno termina sin él', () => {
    const esperado = (...eventos: EventoAgente[]) => armarRecorrido(eventos, () => [], true)
    expect(esperado()).toMatchObject({ filtro: 'en_curso', orquestador: { decision: null } })
    for (const final of [respuesta, sinCupo]) {
      expect(esperado(final)).toMatchObject({ filtro: 'sin_dato', orquestador: null })
    }
    expect(armar().orquestador).toBeNull()
  })

  it('la animación sale de la pregunta, pasa por él y llega al elegido o a la respuesta', () => {
    expect(programar(armar(ruta('estado_cuenta'), activo(), herramienta('a')), 0)).toEqual({
      tramos: 5,
      orquestador: 0,
      agente: 3,
      acciones: [4],
      final: null,
      siguiente: null,
    })
    expect(programar(armar(ruta(null), respuesta), 0)).toEqual({
      tramos: 6,
      orquestador: 0,
      agente: null,
      acciones: [],
      final: 3,
      siguiente: 5,
    })
  })
})

describe('programar', () => {
  const recorrido = armar(activo(), herramienta('a'), herramienta('b'), respuesta)

  it('lo que llega junto sale en orden', () => {
    expect(programar(recorrido, 0)).toEqual({
      tramos: 8,
      orquestador: null,
      agente: 0,
      acciones: [3, 4],
      final: 5,
      siguiente: 7,
    })
  })

  it('solo lo nuevo se anima', () => {
    expect(programar(recorrido, 3)).toEqual({
      tramos: 3,
      orquestador: null,
      agente: null,
      acciones: [null, null],
      final: 0,
      siguiente: 2,
    })
    expect(programar(recorrido, Infinity).tramos).toBe(0)
  })

  it('sin agente no hay de dónde salir', () => {
    expect(programar(armar(respuesta), 0)).toMatchObject({
      tramos: 0,
      final: null,
      siguiente: null,
    })
  })

  it('si el filtro de entrada la detuvo, la respuesta sigue en dos tramos', () => {
    expect(programar(armar(final({ bloqueo: 'entrada' })), 0)).toEqual({
      tramos: 3,
      orquestador: null,
      agente: null,
      acciones: [],
      final: 0,
      siguiente: 2,
    })
  })
})
