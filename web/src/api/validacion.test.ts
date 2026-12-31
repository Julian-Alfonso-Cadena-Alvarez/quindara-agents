import { describe, expect, it } from 'vitest'

import indicePublicado from '../../public/recordings/index.json'
import alDia from '../../public/recordings/estado-cuenta-al-dia.json'
import mora120 from '../../public/recordings/estado-cuenta-mora-120.json'
import mora45 from '../../public/recordings/estado-cuenta-mora-45.json'
import { contexto } from '../pruebas/contexto.ts'
import fixture from './__fixtures__/prueba-dos-turnos.json'
import conOrquestador from './__fixtures__/prueba-orquestador.json'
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
    expect(validarGrabacion(conOrquestador)).toEqual(conOrquestador)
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

  it('la decisión de un asesor es sobre el acuerdo que se pidió en ese turno', () => {
    const eventos = [
      { t_ms: 0, evento: 'pendiente_aprobacion', datos: { tipo: 'acuerdo', id: 21 } },
      { t_ms: 1, evento: 'respuesta', datos: { texto: 'x' } },
    ]
    const con = (decision: unknown) => ({
      ...fixture,
      turnos: [{ mensaje_usuario: 'x', eventos, decision }],
    })
    const buena = con({ acuerdo_id: 21, estado: 'aprobado' })
    expect(validarGrabacion(buena)).toEqual(buena)
    expect(() => validarGrabacion(con({ acuerdo_id: 22, estado: 'aprobado' }))).toThrow(
      '"turnos[0].decision.acuerdo_id"',
    )
    expect(() => validarGrabacion(con({ acuerdo_id: 21, estado: 'pendiente' }))).toThrow(
      '"turnos[0].decision.estado"',
    )
  })
})

describe('contexto', () => {
  const con = (cambio: unknown) => ({ ...fixture, contexto: cambio })
  const [credito] = contexto.creditos
  const conCredito = (cambio: object) =>
    con({ ...contexto, creditos: [{ ...credito, ...cambio }] })

  it('puede faltar o ser null', () => {
    expect(validarGrabacion(fixture).contexto).toBeUndefined()
    expect(validarGrabacion(con(null)).contexto).toBeUndefined()
  })

  it('acepta una ficha completa y las publicadas sin alterarlas', () => {
    expect(validarGrabacion(con(contexto)).contexto).toEqual(contexto)
    for (const publicada of [alDia, mora45, mora120]) {
      expect(validarGrabacion(publicada)).toEqual(publicada)
    }
  })

  it.each([
    ['un texto', con('x'), 'contexto'],
    ['sin créditos', con({ ...contexto, creditos: [] }), 'contexto.creditos'],
    ['un saldo numérico', con({ ...contexto, saldo_total: 5 }), 'contexto.saldo_total'],
    ['mora negativa', con({ ...contexto, dias_mora: -1 }), 'contexto.dias_mora'],
    ['un día con hora', con({ ...contexto, fecha_datos: '2026-12-23T00:00' }), 'contexto.fecha_datos'],
    ['un día imposible', con({ ...contexto, fecha_datos: '2026-02-31' }), 'contexto.fecha_datos'],
    ['otro estado', conCredito({ estado: 'otro' }), 'contexto.creditos[0].estado'],
    ['cuotas con decimales', conCredito({ cuotas_pagadas: 1.5 }), 'contexto.creditos[0].cuotas_pagadas'],
    ['vencida_desde ausente', conCredito({ vencida_desde: undefined }), 'contexto.creditos[0].vencida_desde'],
    [
      'una próxima cuota incompleta',
      conCredito({ proxima_cuota: { numero: 1, vence: '2027-01-02' } }),
      'contexto.creditos[0].proxima_cuota.valor',
    ],
    [
      'cuatro pagos',
      con({ ...contexto, ultimos_pagos: Array(4).fill(contexto.ultimos_pagos[0]) }),
      'contexto.ultimos_pagos',
    ],
    [
      'un pago sin canal',
      con({ ...contexto, ultimos_pagos: [{ ...contexto.ultimos_pagos[0], canal: '' }] }),
      'contexto.ultimos_pagos[0].canal',
    ],
  ])('rechaza %s y nombra el campo', (_caso, valor, ruta) => {
    expect(() => validarGrabacion(valor)).toThrow(ErrorGrabacion)
    expect(() => validarGrabacion(valor)).toThrow(`"${ruta}"`)
  })
})

describe('validarEvento', () => {
  it('exige que el orquestador elija una de las opciones o ninguna', () => {
    const validar = (cambio: object) => () =>
      validarEvento('enrutamiento', { opciones: ['a', 'b'], elegido: 'a', motivo: 'm', ...cambio })
    expect(validar({})).not.toThrow()
    expect(validar({ elegido: null })).not.toThrow()
    expect(validar({ elegido: 'c' })).toThrow('elegido')
    expect(validar({ elegido: undefined })).toThrow('elegido')
    expect(validar({ opciones: [] })).toThrow('opciones')
    expect(validar({ motivo: '' })).toThrow('motivo')
  })

  it('las fuentes son opcionales y no admiten un enlace a otra parte', () => {
    const fuente = { documento: 'pqrs', titulo: 'T', seccion: 'S', ancla: 'como-se-radica' }
    const validar = (fuentes?: unknown) => validarEvento('respuesta', { texto: 'x', fuentes })
    expect(validar()).toEqual({ evento: 'respuesta', datos: { texto: 'x' } })
    expect(validar([fuente])).toEqual({
      evento: 'respuesta',
      datos: { texto: 'x', fuentes: [fuente] },
    })
    expect(() => validar([{ ...fuente, ancla: '../x' }])).toThrow('fuentes[0].ancla')
    expect(() => validar([{ ...fuente, seccion: '' }])).toThrow('fuentes[0].seccion')
    expect(() => validar({})).toThrow('fuentes')
  })

  it('los créditos consultados son opcionales y son enteros', () => {
    const datos = { agente: 'a', nombre: 'n', argumentos_sin_pii: {}, resultado_resumido: 'r' }
    const validar = (creditos?: unknown) => validarEvento('herramienta', { ...datos, creditos })
    expect(validar()).toEqual({ evento: 'herramienta', datos })
    expect(validar([1, 2])).toEqual({
      evento: 'herramienta',
      datos: { ...datos, creditos: [1, 2] },
    })
    expect(() => validar(['1'])).toThrow('creditos[0]')
    expect(() => validar(1)).toThrow('creditos')
  })

  it('fallo solo puede faltar o ser verdadero', () => {
    const validar = (fallo?: unknown) => validarEvento('respuesta', { texto: 'x', fallo })
    expect(validar()).toEqual({ evento: 'respuesta', datos: { texto: 'x' } })
    expect(validar(true)).toEqual({ evento: 'respuesta', datos: { texto: 'x', fallo: true } })
    expect(() => validar('sí')).toThrow('fallo')
    expect(() => validar(false)).toThrow('fallo')
  })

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

/** Las que leen los créditos de una persona: la página marca los que consultaron. */
const LEEN_CREDITOS = new Set([
  'consultar_creditos',
  'proximo_pago',
  'consultar_mora',
  'simular_acuerdo',
  'proponer_acuerdo',
  'generar_certificado_pdf',
])

describe('las grabaciones publicadas dicen qué créditos se consultaron', () => {
  it.each([
    ['al día', alDia],
    ['45 días de mora', mora45],
    ['120 días de mora', mora120],
  ])('%s', (_caso, publicada) => {
    const { contexto: ficha, turnos } = validarGrabacion(publicada)
    const suyos = (ficha?.creditos ?? []).map((credito) => credito.credito_id)
    const consultas = turnos
      .flatMap((turno) => turno.eventos)
      .flatMap((evento) => (evento.evento === 'herramienta' ? [evento.datos] : []))
      .filter((datos) => LEEN_CREDITOS.has(datos.nombre))
    expect(consultas).not.toHaveLength(0)
    for (const { nombre, creditos } of consultas) {
      expect(creditos, nombre).toBeDefined()
      expect(suyos, nombre).toEqual(expect.arrayContaining(creditos!))
    }
  })
})
