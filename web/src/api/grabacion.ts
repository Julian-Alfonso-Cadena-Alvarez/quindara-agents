import type { EstadoDecidido } from './acuerdo.ts'
import type { EventoAgente } from './eventos.ts'

/** Formato documentado en `docs/formato-grabaciones.md`; lo escribe `scripts/record.py`. */
export type EventoGrabado = EventoAgente & {
  /** Milisegundos desde el inicio del turno. */
  t_ms: number
}

export interface TurnoGrabado {
  mensaje_usuario: string
  eventos: EventoGrabado[]
  /** Lo que decidió el asesor, después de la respuesta, sobre el acuerdo pedido en este turno. */
  decision?: { acuerdo_id: number; estado: EstadoDecidido }
}

export const CANALES = ['clientes', 'interno'] as const
export type Canal = (typeof CANALES)[number]

export interface ResumenGrabacion {
  id: string
  titulo: string
  personaje: string
  /** ISO 8601 con zona horaria. */
  fecha_grabacion: string
}

export const ESTADOS_CREDITO = ['al_dia', 'en_mora', 'cancelado'] as const
export type EstadoCredito = (typeof ESTADOS_CREDITO)[number]

export interface CreditoContexto {
  credito_id: number
  producto: string
  estado: EstadoCredito
  monto: string
  tasa: string
  plazo_meses: number
  cuotas_pagadas: number
  cuotas_vencidas: number
  cuotas_por_vencer: number
  saldo: string
  valor_vencido: string
  /** `AAAA-MM-DD`, como todas las fechas de la ficha. */
  vencida_desde: string | null
  dias_mora: number
  proxima_cuota: { numero: number; vence: string; valor: string } | null
}

export interface PagoContexto {
  credito_id: number
  fecha: string
  valor: string
  canal: string
}

/** Datos de la persona en la base el día de la grabación. Los montos ya vienen con formato. */
export interface Contexto {
  fecha_datos: string
  saldo_total: string
  valor_vencido_total: string
  /** Los del crédito más atrasado. */
  dias_mora: number
  creditos: CreditoContexto[]
  /** Del más reciente al más antiguo. */
  ultimos_pagos: PagoContexto[]
}

export interface Grabacion extends ResumenGrabacion {
  version: 1
  canal: Canal
  persona_id: number
  modelo: string
  /** Sin ella la conversación se reproduce igual. */
  contexto?: Contexto
  turnos: TurnoGrabado[]
}
