import type { DecisionAcuerdo, EstadoDecidido } from './acuerdo.ts'
import type { EventoAgente, Fuente, Herramienta } from './eventos.ts'
import type { Contexto, CreditoContexto, PagoContexto } from './grabacion.ts'

/** Algo que se consultó para responder: datos, sin los textos de la página. */
export type Hallazgo =
  | { tipo: 'saldo' | 'proximo_pago' | 'certificado' | 'mora'; creditos: CreditoContexto[] }
  | { tipo: 'pagos'; pagos: PagoContexto[] }
  | { tipo: 'secciones'; fuentes: Fuente[] }
  | { tipo: 'resultado'; herramienta: string; resultado: string; decision?: EstadoDecidido }
  | { tipo: 'consulta'; de: string; a: string; pregunta: string; respuesta: string }

const DE_CREDITOS = new Map<string, 'saldo' | 'proximo_pago' | 'certificado' | 'mora'>([
  ['consultar_creditos', 'saldo'],
  ['proximo_pago', 'proximo_pago'],
  ['generar_certificado_pdf', 'certificado'],
  ['consultar_mora', 'mora'],
])

const PAGOS_VISIBLES = 3

/** Los créditos que leyó alguna herramienta, también las de un agente consultado. */
export function creditosConsultados(eventos: readonly EventoAgente[]): ReadonlySet<number> {
  return new Set(
    eventos.flatMap((e) => (e.evento === 'herramienta' ? (e.datos.creditos ?? []) : [])),
  )
}

/** Sin datos de la ficha que mostrar queda el resumen: no se adivina de qué crédito habla. */
function deHerramienta(
  { nombre, resultado_resumido, creditos = [] }: Herramienta,
  ficha: Contexto | null,
  fuentes: Fuente[],
  decision?: EstadoDecidido,
): Hallazgo {
  const tipo = DE_CREDITOS.get(nombre)
  if (tipo) {
    const leidos = ficha?.creditos.filter((c) => creditos.includes(c.credito_id)) ?? []
    if (leidos.length > 0) return { tipo, creditos: leidos }
  }
  if (nombre === 'consultar_pagos') {
    const pagos = ficha?.ultimos_pagos.filter((p) => creditos.includes(p.credito_id)) ?? []
    if (pagos.length > 0) return { tipo: 'pagos', pagos: pagos.slice(0, PAGOS_VISIBLES) }
  }
  if (nombre === 'buscar_politicas' && fuentes.length > 0) return { tipo: 'secciones', fuentes }
  return {
    tipo: 'resultado',
    herramienta: nombre,
    resultado: resultado_resumido,
    ...(decision && { decision }),
  }
}

/** Lo que se consultó en un turno, en el orden en que llegó y sin repetir. */
export function hallazgosDe(
  eventos: readonly EventoAgente[],
  ficha: Contexto | null,
  decisiones: readonly DecisionAcuerdo[] = [],
): Hallazgo[] {
  const fuentes = eventos.flatMap((e) => (e.evento === 'respuesta' ? (e.datos.fuentes ?? []) : []))
  const hallazgos = eventos.flatMap((e, i): Hallazgo[] => {
    if (e.evento === 'herramienta') {
      // El backend avisa el pendiente justo después de la herramienta que lo creó.
      const despues = eventos[i + 1]
      const pedido =
        despues?.evento === 'pendiente_aprobacion' && despues.datos.tipo === 'acuerdo'
          ? despues.datos.id
          : null
      const decision = decisiones.find(({ acuerdoId }) => acuerdoId === pedido)
      return [deHerramienta(e.datos, ficha, fuentes, decision?.estado)]
    }
    if (e.evento !== 'consulta_agente') return []
    const { de, a, pregunta, respuesta_resumida } = e.datos
    return [{ tipo: 'consulta', de, a, pregunta, respuesta: respuesta_resumida }]
  })
  return [...new Map(hallazgos.map((h) => [JSON.stringify(h), h])).values()]
}
