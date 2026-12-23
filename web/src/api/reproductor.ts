import type { EstadoFuente, FuenteEventos, Paso } from './fuente.ts'
import type { Grabacion } from './grabacion.ts'

export interface OpcionesReproductor {
  /** 1 = tiempo real; 2 = el doble de rápido. */
  velocidad?: number
  /** Tope de espera entre dos pasos, medido a velocidad 1. */
  esperaMaximaMs?: number
  /** Espera antes del mensaje de cada turno después del primero, medida a velocidad 1. */
  pausaEntreTurnosMs?: number
}

export const OPCIONES_POR_DEFECTO: Required<OpcionesReproductor> = {
  velocidad: 1,
  esperaMaximaMs: 1500,
  pausaEntreTurnosMs: 1200,
}

export interface EstadoReproductor extends EstadoFuente {
  readonly velocidad: number
  readonly totalPasos: number
  /** Aumenta cada vez que empieza desde cero. */
  readonly corrida: number
  /** Se saltó al final: lo que faltaba apareció de una vez. */
  readonly saltada: boolean
}

interface PasoProgramado {
  paso: Paso
  /** Espera desde el paso anterior a velocidad 1, con el tope ya aplicado. */
  esperaMs: number
}

/** Un `setTimeout` mayor se dispara de inmediato. */
const MAXIMO_TEMPORIZADOR = 2 ** 31 - 1

function exigirVelocidad(valor: number): number {
  if (!Number.isFinite(valor) || valor <= 0) {
    throw new RangeError('La velocidad debe ser un número mayor que 0.')
  }
  return valor
}

function exigirEspera(valor: number, nombre: string): number {
  if (!Number.isFinite(valor) || valor < 0) {
    throw new RangeError(`${nombre} debe ser un número mayor o igual a 0.`)
  }
  return valor
}

/** Aplana la grabación en pasos con su espera relativa. */
function programarPasos(
  grabacion: Grabacion,
  esperaMaximaMs: number,
  pausaEntreTurnosMs: number,
): PasoProgramado[] {
  return grabacion.turnos.flatMap(({ mensaje_usuario, eventos }, turno) => {
    let anterior = 0
    const mensaje: PasoProgramado = {
      paso: { tipo: 'mensaje_usuario', turno, texto: mensaje_usuario },
      esperaMs: turno === 0 ? 0 : Math.min(pausaEntreTurnosMs, esperaMaximaMs),
    }
    const programados = eventos.map(({ t_ms, ...evento }): PasoProgramado => {
      const esperaMs = Math.min(t_ms - anterior, esperaMaximaMs)
      anterior = t_ms
      return { paso: { tipo: 'evento', turno, evento }, esperaMs }
    })
    return [mensaje, ...programados]
  })
}

/**
 * Reproduce una grabación como si ocurriera en vivo. No depende de React.
 * Nunca hay más de un temporizador activo, y ninguno fuera de la fase `en_curso`.
 */
export class Reproductor implements FuenteEventos<EstadoReproductor> {
  readonly #programa: readonly PasoProgramado[]
  readonly #oyentes = new Set<() => void>()
  #estado: EstadoReproductor
  #temporizador: ReturnType<typeof setTimeout> | undefined
  /** Espera que falta para el siguiente paso, a velocidad 1. */
  #restanteMs = 0
  #inicioEspera = 0
  #signal: AbortSignal | undefined

  constructor(grabacion: Grabacion, opciones: OpcionesReproductor = {}) {
    const { velocidad, esperaMaximaMs, pausaEntreTurnosMs } = {
      ...OPCIONES_POR_DEFECTO,
      ...opciones,
    }
    this.#programa = programarPasos(
      grabacion,
      exigirEspera(esperaMaximaMs, 'esperaMaximaMs'),
      exigirEspera(pausaEntreTurnosMs, 'pausaEntreTurnosMs'),
    )
    this.#estado = {
      fase: 'inactivo',
      pasos: [],
      error: null,
      velocidad: exigirVelocidad(velocidad),
      totalPasos: this.#programa.length,
      corrida: 0,
      saltada: false,
    }
  }

  readonly obtenerEstado = (): EstadoReproductor => this.#estado

  readonly suscribir = (oyente: () => void): (() => void) => {
    // Envoltura propia: suscribir dos veces la misma función da dos bajas independientes.
    const avisar = () => oyente()
    this.#oyentes.add(avisar)
    return () => {
      this.#oyentes.delete(avisar)
    }
  }

  readonly iniciar = (signal?: AbortSignal): void => {
    this.#detenerEspera()
    this.#soltarSignal()
    this.#signal = signal
    this.#estado = { ...this.#estado, corrida: this.#estado.corrida + 1, saltada: false }
    if (signal?.aborted) {
      this.#cambiar({ fase: 'cancelado', pasos: [] })
      return
    }
    signal?.addEventListener('abort', this.cancelar)
    this.#restanteMs = this.#programa[0]?.esperaMs ?? 0
    this.#avanzar([])
  }

  /** Vuelve a empezar desde cero con la misma señal de cancelación. */
  readonly reiniciar = (): void => this.iniciar(this.#signal)

  readonly pausar = (): void => {
    if (this.#estado.fase !== 'en_curso') return
    this.#detenerEspera()
    this.#cambiar({ fase: 'pausado' })
  }

  /** Continúa donde se pausó; si aún no ha empezado, empieza. */
  readonly reanudar = (): void => {
    const { fase } = this.#estado
    if (fase === 'inactivo') {
      this.iniciar()
    } else if (fase === 'pausado') {
      this.#esperar()
      this.#cambiar({ fase: 'en_curso' })
    }
  }

  /** Muestra de una vez todos los pasos que faltan. */
  readonly saltarAlFinal = (): void => {
    const { fase } = this.#estado
    if (fase === 'cancelado' || fase === 'terminado') return
    this.#detenerEspera()
    this.#estado = { ...this.#estado, saltada: true }
    this.#terminar(this.#programa.map(({ paso }) => paso))
  }

  /** Se aplica de inmediato, también a la espera que está corriendo. */
  readonly cambiarVelocidad = (velocidad: number): void => {
    exigirVelocidad(velocidad)
    const enCurso = this.#estado.fase === 'en_curso'
    // La espera transcurrida se mide con la velocidad anterior y la que falta, con la nueva.
    if (enCurso) this.#detenerEspera()
    this.#estado = { ...this.#estado, velocidad }
    if (enCurso) this.#esperar()
    this.#avisar()
  }

  /** Detiene la reproducción y conserva lo ya mostrado. `reiniciar` puede empezar otra vez. */
  readonly cancelar = (): void => {
    const { fase } = this.#estado
    if (fase !== 'en_curso' && fase !== 'pausado') return
    this.#detenerEspera()
    this.#soltarSignal()
    this.#cambiar({ fase: 'cancelado' })
  }

  /** Emite el paso que toca y los que siguen sin espera, y programa el siguiente. */
  #avanzar(previos: readonly Paso[]): void {
    const pasos = [...previos]
    while (this.#restanteMs <= 0 && pasos.length < this.#programa.length) {
      pasos.push(this.#programa[pasos.length].paso)
      this.#restanteMs = this.#programa[pasos.length]?.esperaMs ?? 0
    }
    if (pasos.length === this.#programa.length) {
      this.#terminar(pasos)
      return
    }
    // Se programa antes de avisar: un oyente puede pausar o cancelar sin dejar nada colgado.
    this.#esperar()
    this.#cambiar({ fase: 'en_curso', pasos })
  }

  #terminar(pasos: readonly Paso[]): void {
    this.#soltarSignal()
    this.#cambiar({ fase: 'terminado', pasos })
  }

  #esperar(): void {
    this.#inicioEspera = performance.now()
    this.#temporizador = setTimeout(
      () => {
        this.#temporizador = undefined
        this.#restanteMs = 0
        this.#avanzar(this.#estado.pasos)
      },
      Math.min(this.#restanteMs / this.#estado.velocidad, MAXIMO_TEMPORIZADOR),
    )
  }

  /** Quita el temporizador y guarda cuánto faltaba. */
  #detenerEspera(): void {
    if (this.#temporizador === undefined) return
    clearTimeout(this.#temporizador)
    this.#temporizador = undefined
    const transcurrido = (performance.now() - this.#inicioEspera) * this.#estado.velocidad
    this.#restanteMs = Math.max(0, this.#restanteMs - transcurrido)
  }

  /** Deja de escuchar la señal, pero la recuerda para `reiniciar`. */
  #soltarSignal(): void {
    this.#signal?.removeEventListener('abort', this.cancelar)
  }

  #cambiar(cambios: Partial<EstadoFuente>): void {
    this.#estado = { ...this.#estado, ...cambios }
    this.#avisar()
  }

  #avisar(): void {
    for (const oyente of [...this.#oyentes]) oyente()
  }
}
