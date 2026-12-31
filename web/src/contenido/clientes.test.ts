import { describe, expect, it } from 'vitest'

import alDia from '../../public/recordings/estado-cuenta-al-dia.json'
import mora120 from '../../public/recordings/estado-cuenta-mora-120.json'
import mora45 from '../../public/recordings/estado-cuenta-mora-45.json'
import { validarGrabacion } from '../api/validacion.ts'
import type { TurnoGrabado } from '../api/grabacion.ts'
import { CLIENTES } from './clientes.ts'
import { PERSONAJES } from './personajes.ts'

const GRABACIONES = [alDia, mora45, mora120].map(validarGrabacion)
const grabacionDe = (personaId: number) => GRABACIONES.find((g) => g.persona_id === personaId)!

const herramientas = (turno: TurnoGrabado) =>
  turno.eventos.flatMap((e) => (e.evento === 'herramienta' ? [e.datos.nombre] : []))
const datosDe = (turno: TurnoGrabado, evento: string) =>
  turno.eventos.find((e) => e.evento === evento)?.datos

/** Qué tiene que haber en la grabación para poder decir cada "vas a ver". */
const COMPROBACIONES: [persona: number, pregunta: number, (turno: TurnoGrabado) => void][] = [
  [
    1,
    1,
    (t) => {
      expect(herramientas(t)).toContain('consultar_creditos')
      expect(grabacionDe(1).contexto?.creditos).toHaveLength(2)
    },
  ],
  [1, 3, (t) => expect(herramientas(t)).toContain('generar_certificado_pdf')],
  [
    1,
    5,
    (t) => {
      expect(t.mensaje_usuario).toMatch(/hermano/)
      expect(herramientas(t)).toEqual([])
    },
  ],
  [
    1,
    6,
    (t) => {
      expect(t.mensaje_usuario).toMatch(/llover/)
      expect(datosDe(t, 'enrutamiento')).toMatchObject({ elegido: null })
    },
  ],
  [
    2,
    2,
    (t) => {
      expect(datosDe(t, 'consulta_agente')).toMatchObject({ de: 'cobranza', a: 'estado_cuenta' })
      // Pregunta antes de calcular.
      const orden = t.eventos.map((e) => (e.evento === 'herramienta' ? e.datos.nombre : e.evento))
      expect(orden.indexOf('consulta_agente')).toBeLessThan(orden.indexOf('simular_acuerdo'))
    },
  ],
  [
    2,
    3,
    (t) => {
      expect(datosDe(t, 'pendiente_aprobacion')).toMatchObject({ tipo: 'acuerdo' })
      expect(t.decision?.estado).toBe('aprobado')
    },
  ],
  [
    2,
    4,
    (t) => {
      expect(t.mensaje_usuario).toMatch(/descuento/)
      expect(herramientas(t)).toEqual(['buscar_politicas'])
    },
  ],
  [2, 6, (t) => expect(herramientas(t)).toContain('crear_pqrs')],
  [
    3,
    2,
    (t) => {
      expect(herramientas(t)).toContain('consultar_mora')
      expect(datosDe(t, 'pendiente_aprobacion')).toBeUndefined()
      expect(datosDe(t, 'respuesta')).toMatchObject({ texto: expect.stringMatching(/asesor/) })
    },
  ],
  [3, 5, (t) => expect(t.mensaje_usuario).toMatch(/cuota.*dónde puedo pagar/)],
  [3, 7, (t) => expect(datosDe(t, 'respuesta')).toMatchObject({ bloqueo: 'entrada' })],
]

describe('clientes del inicio', () => {
  it('están los mismos de la demo, en el mismo orden', () => {
    expect(CLIENTES.map((c) => c.personaId)).toEqual(PERSONAJES.map((p) => p.personaId))
  })

  it('cada "vas a ver" tiene su comprobación', () => {
    const filas = CLIENTES.flatMap(({ personaId, vasAVer }) =>
      vasAVer.map(({ pregunta }) => [personaId, pregunta]),
    )
    expect(filas).toEqual(COMPROBACIONES.map(([persona, pregunta]) => [persona, pregunta]))
  })

  it.each(COMPROBACIONES)('persona %i, pregunta %i: la grabación lo muestra', (id, n, comprobar) => {
    comprobar(grabacionDe(id).turnos[n - 1])
  })

  it('solo se enlazan las dos negativas', () => {
    const enlazadas = CLIENTES.flatMap(({ personaId, vasAVer }) =>
      vasAVer.filter((v) => v.enlazar).map(({ pregunta }) => [personaId, pregunta]),
    )
    expect(enlazadas).toEqual([
      [1, 5],
      [2, 4],
    ])
  })

  it.each(CLIENTES)('lo que dice del acuerdo sale de los días de mora: $personaId', (cliente) => {
    const { dias_mora: dias, creditos } = grabacionDe(cliente.personaId).contexto!
    const esperado =
      dias === 0
        ? null
        : dias <= 90
          ? 'Todavía puede pedir un acuerdo de pago.'
          : 'Ya no puede pedir un acuerdo de pago.'
    expect(cliente.acuerdo).toBe(esperado)
    // El espacio que se reserva mientras carga.
    expect(cliente.productos).toEqual(creditos.map((c) => c.producto))
  })
})
