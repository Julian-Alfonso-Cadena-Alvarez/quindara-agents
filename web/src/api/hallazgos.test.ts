import { describe, expect, it } from 'vitest'

import { contexto } from '../pruebas/contexto.ts'
import { consulta, herramienta, respuesta } from '../pruebas/eventos.ts'
import type { DecisionAcuerdo } from './acuerdo.ts'
import type { EventoAgente } from './eventos.ts'
import { creditosConsultados, hallazgosDe } from './hallazgos.ts'

const [mora, pagado] = contexto.creditos
const pago = (credito_id: number, fecha: string) => ({
  credito_id,
  fecha,
  valor: '$ 100.000',
  canal: 'PSE',
})
const fuente = {
  documento: '04-mora-y-acuerdos.md',
  titulo: 'Mora y acuerdos',
  seccion: 'Acuerdos de pago',
  ancla: 'acuerdos-de-pago',
}
const citada: EventoAgente = { evento: 'respuesta', datos: { texto: 'Listo', fuentes: [fuente] } }
const resultado = (nombre: string, resumen = 'ok') => ({
  tipo: 'resultado',
  herramienta: nombre,
  resultado: resumen,
})

const decidido = (acuerdoId: number) => ({ acuerdoId, estado: 'aprobado' }) as const

describe('creditosConsultados', () => {
  it('une los créditos de todas las herramientas', () => {
    const eventos = [herramienta('a', 'ok', [7]), herramienta('b', 'ok', [7, 8])]
    expect(creditosConsultados(eventos)).toEqual(new Set([7, 8]))
    expect(creditosConsultados([herramienta('a'), respuesta])).toEqual(new Set())
  })
})

describe('hallazgosDe', () => {
  it.each([
    ['consultar_creditos', 'saldo'],
    ['proximo_pago', 'proximo_pago'],
    ['generar_certificado_pdf', 'certificado'],
    ['consultar_mora', 'mora'],
  ])('cada herramienta muestra lo suyo: %s', (nombre, tipo) => {
    expect(hallazgosDe([herramienta(nombre, 'ok', [8]), respuesta], contexto)).toEqual([
      { tipo, creditos: [pagado] },
    ])
  })

  it('los pagos son tres como máximo y del crédito consultado', () => {
    const delSiete = ['2025-10-01', '2025-09-01', '2025-08-01', '2025-07-01'].map((f) => pago(7, f))
    const ficha = { ...contexto, ultimos_pagos: [pago(8, '2025-11-01'), ...delSiete] }
    expect(hallazgosDe([herramienta('consultar_pagos', 'ok', [7])], ficha)).toEqual([
      { tipo: 'pagos', pagos: delSiete.slice(0, 3) },
    ])
  })

  it('sin pagos en la ficha de ese crédito muestra el resumen', () => {
    expect(hallazgosDe([herramienta('consultar_pagos', 'ok', [8])], contexto)).toEqual([
      resultado('consultar_pagos'),
    ])
  })

  it('los lineamientos muestran las secciones citadas', () => {
    const buscar = herramienta('buscar_politicas', '4 secciones')
    expect(hallazgosDe([buscar, citada], contexto)).toEqual([
      { tipo: 'secciones', fuentes: [fuente] },
    ])
    expect(hallazgosDe([buscar, respuesta], contexto)).toEqual([
      resultado('buscar_politicas', '4 secciones'),
    ])
  })

  it.each(['crear_pqrs', 'simular_acuerdo', 'proponer_acuerdo'])(
    'PQRS, simulación y acuerdo muestran su resultado: %s',
    (nombre) => {
      const hallados = hallazgosDe([herramienta(nombre, 'Hecho', [7])], contexto, [decidido(21)])
      expect(hallados).toStrictEqual([resultado(nombre, 'Hecho')])
    },
  )

  it('la decisión va solo con el acuerdo que se pidió', () => {
    const rechazada = herramienta('proponer_acuerdo', 'No aplica el acuerdo de pago')
    const aceptada = herramienta('proponer_acuerdo', 'Acuerdo 21 pendiente de aprobación')
    const pendiente: EventoAgente = {
      evento: 'pendiente_aprobacion',
      datos: { tipo: 'acuerdo', id: 21 },
    }
    expect(hallazgosDe([rechazada, aceptada, pendiente], contexto, [decidido(21)])).toStrictEqual([
      resultado('proponer_acuerdo', 'No aplica el acuerdo de pago'),
      {
        ...resultado('proponer_acuerdo', 'Acuerdo 21 pendiente de aprobación'),
        decision: 'aprobado',
      },
    ])
    expect(hallazgosDe([rechazada, respuesta], contexto, [decidido(21)])).toStrictEqual([
      resultado('proponer_acuerdo', 'No aplica el acuerdo de pago'),
    ])
  })

  it('con dos acuerdos en un turno, cada uno lleva su decisión', () => {
    const pedir = (id: number): EventoAgente[] => [
      herramienta('proponer_acuerdo', `Acuerdo ${id}`),
      { evento: 'pendiente_aprobacion', datos: { tipo: 'acuerdo', id } },
    ]
    const decisionesDe = (...decisiones: DecisionAcuerdo[]) =>
      hallazgosDe([...pedir(21), ...pedir(22), respuesta], contexto, decisiones).map(
        (h) => 'decision' in h && h.decision,
      )
    expect(decisionesDe(decidido(22))).toEqual([false, 'aprobado'])
    expect(decisionesDe(decidido(22), { acuerdoId: 21, estado: 'rechazado' })).toEqual([
      'rechazado',
      'aprobado',
    ])
    expect(decisionesDe(decidido(99))).toEqual([false, false])
  })

  it('la consulta entre agentes conserva su lugar', () => {
    const eventos = [
      herramienta('consultar_mora', 'ok', [7]),
      herramienta('consultar_creditos', 'ok', [7]),
      consulta,
      herramienta('simular_acuerdo', '10 opciones simuladas', [7]),
    ]
    const hallados = hallazgosDe(eventos, contexto)
    expect(hallados.map((h) => h.tipo)).toEqual(['mora', 'saldo', 'consulta', 'resultado'])
    expect(hallados[2]).toEqual({
      tipo: 'consulta',
      de: 'estado_cuenta',
      a: 'cobranza',
      pregunta: '¿Califica?',
      respuesta: 'Sí',
    })
  })

  it('sin créditos en el evento o sin ficha no adivina', () => {
    const unSoloCredito = { ...contexto, creditos: [mora] }
    const esperado = [resultado('consultar_creditos', '1 crédito')]
    const sinCampo = herramienta('consultar_creditos', '1 crédito')
    const conCampo = herramienta('consultar_creditos', '1 crédito', [7])
    const ajeno = herramienta('consultar_creditos', '1 crédito', [99])
    expect(hallazgosDe([sinCampo], unSoloCredito)).toEqual(esperado)
    expect(hallazgosDe([conCampo], null)).toEqual(esperado)
    expect(hallazgosDe([ajeno], unSoloCredito)).toEqual(esperado)
  })

  it('una herramienta desconocida muestra su resultado', () => {
    expect(hallazgosDe([herramienta('nueva', 'Algo', [7])], contexto)).toEqual([
      resultado('nueva', 'Algo'),
    ])
  })

  it('no repite lo mismo', () => {
    const consultar = herramienta('consultar_creditos', 'ok', [7])
    expect(hallazgosDe([consultar, consultar], contexto)).toEqual([
      { tipo: 'saldo', creditos: [mora] },
    ])
  })
})
