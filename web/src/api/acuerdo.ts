import type { Turno } from './turnos.ts'

export const ESTADOS_ACUERDO = ['pendiente', 'aprobado', 'rechazado'] as const
export type EstadoAcuerdo = (typeof ESTADOS_ACUERDO)[number]

export const DECISIONES = ['aprobado', 'rechazado'] as const satisfies readonly EstadoAcuerdo[]
export type EstadoDecidido = (typeof DECISIONES)[number]

/** Lo que un asesor ya decidió sobre un acuerdo. */
export interface DecisionAcuerdo {
  acuerdoId: number
  estado: EstadoDecidido
}

/** Lo que ve quien decide. Las cifras llegan ya escritas por la API. */
export interface Acuerdo {
  id: number
  creditoId: number
  producto: string
  valorVencido: string
  diasMora: number
  diasMoraMaximo: number
  cuotas: number
  valorCuota: string
  estado: EstadoAcuerdo
}

/** Acuerdos que se pidieron en estos turnos, del más antiguo al más reciente. */
export function acuerdosPedidos(turnos: readonly Turno[]): number[] {
  return turnos.flatMap(({ chat }) =>
    chat.flatMap((e) =>
      e.evento === 'pendiente_aprobacion' && e.datos.tipo === 'acuerdo' ? [e.datos.id] : [],
    ),
  )
}
