import { describe, expect, it } from 'vitest'

import sesion from '../../../src/quindara/sesion.py?raw'
import { activo, respuesta, ruta, sinCupo } from '../pruebas/eventos.ts'
import type { EventoAgente } from './eventos.ts'
import type { Paso } from './fuente.ts'
import { historialDe, TURNOS_HISTORIAL } from './historial.ts'
import { agruparPorTurno } from './turnos.ts'

/** Cada argumento son los eventos de una pregunta. */
const turnos = (...conversacion: EventoAgente[][]) =>
  agruparPorTurno(
    conversacion.flatMap((eventos, turno): Paso[] => [
      { tipo: 'mensaje_usuario', turno, texto: `Pregunta ${turno + 1}` },
      ...eventos.map((evento): Paso => ({ tipo: 'evento', turno, evento })),
    ]),
  )

const atendida = [activo(), respuesta]
const texto = (datos: { bloqueo?: 'entrada' | 'salida'; fallo?: true }): EventoAgente => ({
  evento: 'respuesta',
  datos: { texto: 'Texto fijo', ...datos },
})
const numeros = (preguntas: readonly { numero: number }[] | null) =>
  preguntas?.map((p) => p.numero)

describe('historialDe', () => {
  it('la primera pregunta no tiene nada antes', () => {
    expect(historialDe(turnos(atendida), 1)).toEqual({
      antes: [],
      despues: [{ numero: 1, mensaje: 'Pregunta 1', agente: 'estado_cuenta' }],
      sinGuardar: null,
    })
  })

  it('con ocho preguntas recuerda las seis últimas', () => {
    const ocho = turnos(...Array.from({ length: 8 }, () => atendida))
    const { antes, despues } = historialDe(ocho, 8)
    expect(numeros(antes)).toEqual([2, 3, 4, 5, 6, 7])
    expect(numeros(despues)).toEqual([3, 4, 5, 6, 7, 8])
  })

  it.each([
    ['entrada', [texto({ bloqueo: 'entrada' })]],
    ['salida', [activo(), texto({ bloqueo: 'salida' })]],
    ['fallo', [activo(), texto({ fallo: true })]],
    ['sin_cupo', [activo(), sinCupo]],
  ])('no suma lo que no se guarda: %s', (motivo, eventos) => {
    const conversacion = turnos(atendida, eventos, atendida)
    const { antes, despues, sinGuardar } = historialDe(conversacion, 2)
    expect(sinGuardar).toBe(motivo)
    expect(despues).toEqual(antes)
    expect(numeros(historialDe(conversacion, 3).antes)).toEqual([1])
  })

  it('la que nadie atiende sí se guarda', () => {
    const { despues, sinGuardar } = historialDe(turnos([ruta(null), respuesta]), 1)
    expect(sinGuardar).toBeNull()
    expect(despues).toEqual([{ numero: 1, mensaje: 'Pregunta 1', agente: null }])
  })

  it('un turno sin terminar no decide', () => {
    expect(historialDe(turnos(atendida, [activo()]), 2)).toMatchObject({
      despues: null,
      sinGuardar: null,
    })
  })

  it('una respuesta detenida o cortada no cuenta después', () => {
    expect(numeros(historialDe(turnos(atendida, [activo()], atendida), 3).antes)).toEqual([1])
  })

  it('sin el campo fallo, un turno que solo trae la respuesta no cuenta', () => {
    expect(historialDe(turnos([respuesta]), 1)).toMatchObject({ despues: [], sinGuardar: 'fallo' })
  })

  it('el tope es el del backend', () => {
    expect(sesion).toMatch(new RegExp(`^TURNOS_HISTORIAL = ${TURNOS_HISTORIAL}$`, 'm'))
  })
})
