import { describe, expect, it } from 'vitest'

import { activo, consulta, herramienta, respuesta, sinCupo } from '../pruebas/eventos.ts'
import { programar } from './animacion.ts'
import type { EventoAgente } from './eventos.ts'
import { armarRecorrido } from './recorrido.ts'

const armar = (...eventos: EventoAgente[]) =>
  armarRecorrido(eventos, (agente) => (agente === 'estado_cuenta' ? ['a', 'b', 'c'] : []))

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

describe('programar', () => {
  const recorrido = armar(activo(), herramienta('a'), herramienta('b'), respuesta)

  it('lo que llega junto sale en orden', () => {
    expect(programar(recorrido, 0)).toEqual({ tramos: 5, agente: 0, acciones: [2, 3], final: 4 })
  })

  it('solo lo nuevo se anima', () => {
    expect(programar(recorrido, 3)).toEqual({
      tramos: 1,
      agente: null,
      acciones: [null, null],
      final: 0,
    })
    expect(programar(recorrido, Infinity).tramos).toBe(0)
  })

  it('sin agente no hay de dónde salir', () => {
    expect(programar(armar(respuesta), 0)).toMatchObject({ tramos: 0, final: null })
  })
})
