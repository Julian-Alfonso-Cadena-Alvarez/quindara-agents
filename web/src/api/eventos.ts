/**
 * Eventos de una conversación. Mismos nombres y campos que
 * `specs/001-plataforma-multiagente/contracts/api.md`: los usan igual el flujo SSE y las grabaciones.
 */

export const MOTIVOS_SIN_CUPO = ['codigo_vencido', 'tope_diario', 'proveedor'] as const
export type MotivoSinCupo = (typeof MOTIVOS_SIN_CUPO)[number]

/** Campos (`datos`) de cada evento, por nombre de evento. */
export interface DatosPorEvento {
  agente_activo: { agente: string }
  consulta_agente: {
    de: string
    a: string
    pregunta: string
    respuesta_resumida: string
    salto: 1 | 2
  }
  herramienta: {
    agente: string
    nombre: string
    argumentos_sin_pii: Record<string, unknown>
    resultado_resumido: string
  }
  pendiente_aprobacion: { tipo: string; id: number }
  respuesta: { texto: string }
  sin_cupo: { motivo: MotivoSinCupo }
}

export type Herramienta = DatosPorEvento['herramienta']

export type NombreEvento = keyof DatosPorEvento

export const NOMBRES_EVENTOS: readonly NombreEvento[] = [
  'agente_activo',
  'consulta_agente',
  'herramienta',
  'pendiente_aprobacion',
  'respuesta',
  'sin_cupo',
]

/** Unión discriminada por `evento`: al comparar `evento`, TypeScript conoce la forma de `datos`. */
export type EventoAgente = {
  [N in NombreEvento]: { evento: N; datos: DatosPorEvento[N] }
}[NombreEvento]
