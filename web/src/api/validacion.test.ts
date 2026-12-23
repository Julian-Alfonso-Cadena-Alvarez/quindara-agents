import { describe, expect, it } from 'vitest'

import indicePublicado from '../../public/recordings/index.json'
import fixture from './__fixtures__/prueba-dos-turnos.json'
import { ErrorGrabacion, validarEvento, validarGrabacion, validarIndice } from './validacion.ts'

const resumen = {
  id: 'a',
  titulo: 'T',
  personaje: 'P',
  fecha_grabacion: '2026-01-01T08:00:00Z',
}

function conEvento(evento: unknown) {
  return { ...fixture, turnos: [{ mensaje_usuario: 'x', eventos: [evento] }] }
}

describe('validarGrabacion', () => {
  it('acepta una grabación completa sin alterarla', () => {
    expect(validarGrabacion(fixture)).toEqual(fixture)
  })

  it.each([
    ['null', null, 'grabación'],
    ['una lista', [], 'grabación'],
    ['otra versión', { ...fixture, version: 2 }, 'version'],
    ['un id con ruta', { ...fixture, id: '../secreto' }, 'id'],
    ['un título ausente', { ...fixture, titulo: undefined }, 'titulo'],
    ['un canal desconocido', { ...fixture, canal: 'otro' }, 'canal'],
    ['persona_id como texto', { ...fixture, persona_id: '1' }, 'persona_id'],
    ['una fecha sin zona', { ...fixture, fecha_grabacion: '2026-01-01T08:00:00' }, 'fecha_grabacion'],
    ['una fecha imposible', { ...fixture, fecha_grabacion: '2026-13-01T08:00:00Z' }, 'fecha_grabacion'],
    ['cero turnos', { ...fixture, turnos: [] }, 'turnos'],
    [
      'un turno sin eventos',
      { ...fixture, turnos: [{ mensaje_usuario: 'x', eventos: [] }] },
      'turnos[0].eventos',
    ],
    [
      'un tiempo negativo',
      conEvento({ t_ms: -1, evento: 'respuesta', datos: { texto: 'x' } }),
      'turnos[0].eventos[0].t_ms',
    ],
    [
      'un evento desconocido',
      conEvento({ t_ms: 0, evento: 'otro', datos: {} }),
      'turnos[0].eventos[0].evento',
    ],
    [
      'datos incompletos',
      conEvento({ t_ms: 0, evento: 'respuesta', datos: {} }),
      'turnos[0].eventos[0].datos.texto',
    ],
  ])('rechaza %s y nombra el campo', (_caso, valor, ruta) => {
    expect(() => validarGrabacion(valor)).toThrow(ErrorGrabacion)
    expect(() => validarGrabacion(valor)).toThrow(`"${ruta}"`)
  })

  it('rechaza eventos fuera de orden', () => {
    const [primero, segundo] = fixture.turnos[0].eventos
    const turnos = [{ mensaje_usuario: 'x', eventos: [segundo, primero] }]
    expect(() => validarGrabacion({ ...fixture, turnos })).toThrow('turnos[0].eventos[1].t_ms')
  })
})

describe('validarEvento', () => {
  it('rechaza un tercer salto y un motivo desconocido', () => {
    const consulta = { de: 'a', a: 'b', pregunta: 'p', respuesta_resumida: '', salto: 3 }
    expect(() => validarEvento('consulta_agente', consulta)).toThrow('salto')
    expect(() => validarEvento('sin_cupo', { motivo: 'otro' })).toThrow('motivo')
  })
})

describe('validarIndice', () => {
  it('acepta la lista vacía', () => {
    expect(validarIndice([])).toEqual([])
  })

  it('acepta el index.json publicado', () => {
    expect(() => validarIndice(indicePublicado)).not.toThrow()
  })

  it('rechaza ids repetidos y lo que no es lista', () => {
    expect(validarIndice([resumen])).toEqual([resumen])
    expect(() => validarIndice([resumen, resumen])).toThrow('repetido')
    expect(() => validarIndice({})).toThrow(ErrorGrabacion)
  })
})
