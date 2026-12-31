/**
 * Eventos de una conversación. Mismos nombres y campos que
 * `specs/001-plataforma-multiagente/contracts/api.md`: los usan igual el flujo SSE y las grabaciones.
 */

export const MOTIVOS_SIN_CUPO = [
  'apagado',
  'codigo_invalido',
  'codigo_vencido',
  'muchos_intentos',
  'proveedor',
  'tope_codigo',
  'tope_conversacion',
  'tope_diario',
] as const
export type MotivoSinCupo = (typeof MOTIVOS_SIN_CUPO)[number]

/** `entrada` revisa la pregunta antes del modelo; `salida`, lo que escribió el modelo. */
export const FILTROS = ['entrada', 'salida'] as const
export type Filtro = (typeof FILTROS)[number]

/** Sección de los lineamientos que citó un agente. `ancla` solo es única dentro de su documento. */
export interface Fuente {
  documento: string
  titulo: string
  seccion: string
  ancla: string
}

/** Campos (`datos`) de cada evento, por nombre de evento. */
export interface DatosPorEvento {
  /** Decisión del orquestador; `elegido` es una de las `opciones`, o `null` si ninguna sirve. */
  enrutamiento: { opciones: string[]; elegido: string | null; motivo: string }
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
    /** Los créditos que leyó la herramienta; falta si no leyó ninguno. */
    creditos?: number[]
  }
  pendiente_aprobacion: { tipo: string; id: number }
  /** `bloqueo`: el filtro que cambió la respuesta por un texto fijo. `fallo`: es una disculpa. */
  respuesta: { texto: string; fuentes?: Fuente[]; bloqueo?: Filtro; fallo?: true }
  sin_cupo: { motivo: MotivoSinCupo }
}

export type Herramienta = DatosPorEvento['herramienta']

export type NombreEvento = keyof DatosPorEvento

export const NOMBRES_EVENTOS: readonly NombreEvento[] = [
  'enrutamiento',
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
