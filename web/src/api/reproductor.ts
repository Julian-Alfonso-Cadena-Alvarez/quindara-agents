import { Escritor, type Escribiendo } from './escritor.ts'
import { guionPregunta, guionRespuesta, type Guion } from './escritura.ts'
import type { EstadoFuente, FuenteEventos, Paso } from './fuente.ts'
import type { Grabacion } from './grabacion.ts'
import { RITMO } from './ritmo.ts'
import { Temporizador } from './temporizador.ts'

export interface OpcionesReproductor {
  /** 1 = tiempo real; 2 = el doble de rápido. */
  velocidad?: number
  /** Tope de espera entre dos pasos, medido a velocidad 1. */
  esperaMaximaMs?: number
  /** Espera antes del mensaje de cada turno después del primero, medida a velocidad 1. */
  pausaEntreTurnosMs?: number
  /** `false`: cada texto aparece completo, pero dura lo mismo para que alcance a leerse. */
  escribir?: boolean
  /**
   * Pregunta con la que empieza la primera vez, desde 1: las anteriores aparecen completas. Si no
   * existe, empieza desde el principio. Reiniciar siempre vuelve a la primera.
   */
  preguntaInicial?: number
  /** Tiempos de la escritura y tope de las esperas de un turno. */
  ritmo?: typeof RITMO
}

export const OPCIONES_POR_DEFECTO: Required<OpcionesReproductor> = {
  velocidad: 1,
  esperaMaximaMs: RITMO.esperaMaximaMs,
  pausaEntreTurnosMs: RITMO.pausaEntreTurnosMs,
  escribir: true,
  preguntaInicial: 1,
  ritmo: RITMO,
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
  /** Solo los textos de la conversación: el paso siguiente espera a que se terminen de escribir. */
  texto?: { tipo: Escribiendo['tipo']; guion: Guion }
}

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
  ritmo: typeof RITMO,
): PasoProgramado[] {
  return grabacion.turnos.flatMap(({ mensaje_usuario, eventos }, turno) => {
    let anterior = 0
    const mensaje: PasoProgramado = {
      paso: { tipo: 'mensaje_usuario', turno, texto: mensaje_usuario },
      esperaMs: turno === 0 ? 0 : pausaEntreTurnosMs,
      texto: { tipo: 'pregunta', guion: guionPregunta(mensaje_usuario, ritmo) },
    }
    const programados = eventos.map(({ t_ms, ...evento }): PasoProgramado => {
      const esperaMs = Math.min(t_ms - anterior, esperaMaximaMs)
      anterior = t_ms
      const programado: PasoProgramado = { paso: { tipo: 'evento', turno, evento }, esperaMs }
      if (evento.evento === 'respuesta') {
        programado.texto = { tipo: 'respuesta', guion: guionRespuesta(evento.datos.texto, ritmo) }
      }
      return programado
    })
    const suma = programados.reduce((total, { esperaMs }) => total + esperaMs, 0)
    if (suma > ritmo.esperasPorTurnoMaximaMs) {
      for (const p of programados) p.esperaMs *= ritmo.esperasPorTurnoMaximaMs / suma
    }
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
  readonly #escribir: boolean
  readonly #espera: Temporizador
  /** Lo que ya está a la vista al empezar por primera vez. */
  #previos: readonly Paso[]
  #estado: EstadoReproductor
  /** Mientras existe, no corre la espera. */
  #escritor: Escritor | undefined
  #signal: AbortSignal | undefined

  constructor(grabacion: Grabacion, opciones: OpcionesReproductor = {}) {
    const { velocidad, esperaMaximaMs, pausaEntreTurnosMs, escribir, preguntaInicial, ritmo } = {
      ...OPCIONES_POR_DEFECTO,
      ...opciones,
    }
    this.#programa = programarPasos(
      grabacion,
      exigirEspera(esperaMaximaMs, 'esperaMaximaMs'),
      exigirEspera(pausaEntreTurnosMs, 'pausaEntreTurnosMs'),
      ritmo,
    )
    this.#escribir = escribir
    const inicio = this.#programa.findIndex(({ paso }) => paso.turno === preguntaInicial - 1)
    this.#previos = this.#programa.slice(0, Math.max(inicio, 0)).map(({ paso }) => paso)
    this.#espera = new Temporizador(exigirVelocidad(velocidad))
    this.#estado = {
      fase: 'inactivo',
      pasos: [],
      escribiendo: null,
      error: null,
      velocidad,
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
    this.#detener()
    this.#soltarSignal()
    this.#signal = signal
    this.#estado = { ...this.#estado, corrida: this.#estado.corrida + 1, saltada: false }
    if (signal?.aborted) {
      this.#cambiar({ fase: 'cancelado', pasos: [], escribiendo: null })
      return
    }
    signal?.addEventListener('abort', this.cancelar)
    const previos = this.#previos
    this.#previos = []
    this.#avanzar(previos)
  }

  /** Vuelve a empezar desde cero con la misma señal de cancelación. */
  readonly reiniciar = (): void => this.iniciar(this.#signal)

  readonly pausar = (): void => {
    if (this.#estado.fase !== 'en_curso') return
    this.#espera.pausar()
    this.#escritor?.pausar()
    this.#cambiar({ fase: 'pausado' })
  }

  /** Continúa donde se pausó; si aún no ha empezado, empieza. */
  readonly reanudar = (): void => {
    const { fase } = this.#estado
    if (fase === 'inactivo') {
      this.iniciar()
    } else if (fase === 'pausado') {
      this.#espera.reanudar()
      this.#escritor?.reanudar()
      this.#cambiar({ fase: 'en_curso' })
    }
  }

  /** Muestra de una vez todos los pasos que faltan. */
  readonly saltarAlFinal = (): void => {
    const { fase } = this.#estado
    if (fase === 'cancelado' || fase === 'terminado') return
    this.#detener()
    this.#estado = { ...this.#estado, saltada: true }
    this.#terminar(this.#programa.map(({ paso }) => paso))
  }

  /** Se aplica de inmediato, también a la espera o la escritura que está corriendo. */
  readonly cambiarVelocidad = (velocidad: number): void => {
    exigirVelocidad(velocidad)
    this.#espera.cambiarVelocidad(velocidad)
    this.#escritor?.cambiarVelocidad(velocidad)
    this.#estado = { ...this.#estado, velocidad }
    this.#avisar()
  }

  /** Detiene la reproducción y conserva lo ya mostrado. `reiniciar` puede empezar otra vez. */
  readonly cancelar = (): void => {
    const { fase } = this.#estado
    if (fase !== 'en_curso' && fase !== 'pausado') return
    this.#detener()
    this.#soltarSignal()
    this.#cambiar({ fase: 'cancelado', escribiendo: null })
  }

  /** Emite los pasos que siguen sin espera y deja corriendo una espera o una escritura. */
  #avanzar(previos: readonly Paso[]): void {
    const pasos = [...previos]
    let escribiendo: Escribiendo | null = null
    // Se programa antes de avisar: un oyente puede pausar o cancelar sin dejar nada colgado.
    while (pasos.length < this.#programa.length) {
      const { paso, texto } = this.#programa[pasos.length]
      pasos.push(paso)
      if (texto && texto.guion.duracionMs > 0) {
        this.#escritor = new Escritor(texto.guion, this.#estado.velocidad, () => {
          this.#escritor = undefined
          this.#continuar(pasos)
        })
        if (this.#escribir) escribiendo = { tipo: texto.tipo, escritura: this.#escritor }
        break
      }
      if (this.#esperar(pasos)) break
    }
    if (this.#escritor === undefined && pasos.length === this.#programa.length) {
      this.#terminar(pasos)
      return
    }
    this.#cambiar({ fase: 'en_curso', pasos, escribiendo })
  }

  /** Se terminó de escribir el último paso. */
  #continuar(pasos: readonly Paso[]): void {
    if (this.#esperar(pasos)) this.#cambiar({ escribiendo: null })
    else this.#avanzar(pasos)
  }

  /** Programa el paso que sigue; `false` si no hay que esperarlo. */
  #esperar(pasos: readonly Paso[]): boolean {
    const esperaMs = this.#programa[pasos.length]?.esperaMs ?? 0
    if (esperaMs <= 0) return false
    this.#espera.programar(esperaMs, () => this.#avanzar(pasos))
    return true
  }

  #terminar(pasos: readonly Paso[]): void {
    this.#soltarSignal()
    this.#cambiar({ fase: 'terminado', pasos, escribiendo: null })
  }

  #detener(): void {
    this.#espera.cancelar()
    this.#escritor?.cancelar()
    this.#escritor = undefined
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
