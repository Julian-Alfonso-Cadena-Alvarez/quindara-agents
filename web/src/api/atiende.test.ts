import { describe, expect, it } from 'vitest'

import { activo, respuesta, ruta, sinCupo } from '../pruebas/eventos.ts'
import { atiendeEn } from './atiende.ts'
import type { EventoAgente } from './eventos.ts'
import { agruparPorTurno } from './turnos.ts'

/** Una conversación con los eventos de cada pregunta. */
const turnos = (...preguntas: EventoAgente[][]) =>
  agruparPorTurno(
    preguntas.flatMap((eventos, turno) => [
      { tipo: 'mensaje_usuario' as const, turno, texto: `Pregunta ${turno + 1}` },
      ...eventos.map((evento) => ({ tipo: 'evento' as const, turno, evento })),
    ]),
    true,
  )

const atendida = [ruta('cobranza'), activo('cobranza'), respuesta]
const fija = (datos: { bloqueo?: 'entrada' | 'salida'; fallo?: true }): EventoAgente => ({
  evento: 'respuesta',
  datos: { texto: 'No puedo.', ...datos },
})

describe('atiendeEn', () => {
  it('elige: nadie ha atendido', () => {
    const elige = { quien: 'orquestador', estado: 'elige' }
    expect(atiendeEn([], false, false)).toEqual(elige)
    // La primera pregunta todavía se escribe.
    expect(atiendeEn(turnos([]), true, true)).toEqual(elige)
    // Terminó sin un agente que atienda el tema.
    expect(atiendeEn(turnos([ruta(null), respuesta]), false, false)).toEqual(elige)
  })

  it('espera: sigue el anterior hasta que se conoce al agente de esta pregunta', () => {
    expect(atiendeEn(turnos([]), true, false)).toEqual({ quien: 'orquestador', estado: 'espera' })
    expect(atiendeEn(turnos(atendida, []), true, false)).toEqual({
      quien: 'cobranza',
      estado: 'espera',
    })
    const conocido = { quien: 'estado_cuenta', estado: 'espera' }
    expect(atiendeEn(turnos(atendida, [ruta('estado_cuenta')]), true, false)).toEqual(conocido)
    expect(atiendeEn(turnos(atendida, [activo()]), true, false)).toEqual(conocido)
  })

  it('atiende: desde que llega la respuesta, aunque todavía se escriba', () => {
    const cobranza = { quien: 'cobranza', estado: 'atiende' }
    expect(atiendeEn(turnos(atendida), true, false)).toEqual(cobranza)
    expect(atiendeEn(turnos(atendida, []), true, true)).toEqual(cobranza)
  })

  it.each<[string, EventoAgente, string]>([
    ['el filtro de entrada', fija({ bloqueo: 'entrada' }), 'filtro'],
    ['el filtro de salida', fija({ bloqueo: 'salida' }), 'filtro_salida'],
    ['un fallo', fija({ fallo: true }), 'sin_respuesta'],
    ['la falta de cupo', sinCupo, 'sin_respuesta'],
  ])('dice la verdad sobre un texto fijo: %s', (_, evento, estado) => {
    const eventos = [ruta('cobranza'), activo('cobranza'), evento]
    expect(atiendeEn(turnos(atendida, eventos), false, false)).toEqual({ quien: 'aviso', estado })
  })

  it('una pregunta detenida en vivo vuelve al anterior', () => {
    expect(atiendeEn(turnos(atendida, [activo()]), false, false)).toEqual({
      quien: 'cobranza',
      estado: 'atiende',
    })
    expect(atiendeEn(turnos([activo()]), false, false)).toEqual({
      quien: 'orquestador',
      estado: 'elige',
    })
  })
})
