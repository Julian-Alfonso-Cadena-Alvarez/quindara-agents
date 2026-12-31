import { describe, expect, it } from 'vitest'

import { activo, respuesta, ruta, sinCupo } from '../pruebas/eventos.ts'
import type { EventoAgente } from './eventos.ts'
import { agruparPorTurno, quienResponde, terminado } from './turnos.ts'

const turno = (...eventos: EventoAgente[]) =>
  agruparPorTurno([
    { tipo: 'mensaje_usuario', turno: 0, texto: 'Hola' },
    ...eventos.map((evento) => ({ tipo: 'evento' as const, turno: 0, evento })),
  ])[0]

const texto = (datos: { bloqueo?: 'entrada' | 'salida'; fallo?: true }): EventoAgente => ({
  evento: 'respuesta',
  datos: { texto: 'Texto fijo', ...datos },
})

describe('quienResponde', () => {
  it.each([
    ['el agente', 'estado_cuenta', [ruta('estado_cuenta'), activo(), respuesta]],
    ['nadie atiende el tema', 'orquestador', [ruta(null), respuesta]],
    ['bloqueo de entrada', 'aviso', [texto({ bloqueo: 'entrada' })]],
    ['bloqueo de salida', 'aviso', [activo(), texto({ bloqueo: 'salida' })]],
    ['fallo', 'aviso', [activo(), texto({ fallo: true })]],
    ['solo la respuesta', 'aviso', [respuesta]],
    ['sin cupo', 'aviso', [activo(), sinCupo]],
    ['sin terminar, con agente', 'estado_cuenta', [activo()]],
    ['sin terminar, ya elegido', 'estado_cuenta', [ruta('estado_cuenta')]],
    ['sin terminar, sin eventos', 'orquestador', []],
  ])('%s: %s', (_caso, quien, eventos) => {
    expect(quienResponde(turno(...eventos))).toBe(quien)
  })
})

describe('terminado', () => {
  it('exige la respuesta o el aviso de cupo', () => {
    expect(terminado(turno(activo()))).toBe(false)
    expect(terminado(turno(respuesta))).toBe(true)
    expect(terminado(turno(sinCupo))).toBe(true)
  })
})
