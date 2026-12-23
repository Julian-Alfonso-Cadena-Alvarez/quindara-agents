import { visiblesEn, type Guion } from './escritura.ts'
import { CUADRO_MS } from './ritmo.ts'
import { Temporizador } from './temporizador.ts'

/** Lo que necesita quien pinta el texto. Encaja en `useSyncExternalStore`. */
export interface Escritura {
  /** Cuántos caracteres se ven. */
  readonly obtenerVisibles: () => number
  readonly suscribir: (oyente: () => void) => () => void
}

/** El texto que se está escribiendo: siempre el último de su tipo en la conversación. */
export interface Escribiendo {
  readonly tipo: 'pregunta' | 'respuesta'
  readonly escritura: Escritura
}

/**
 * Lleva el tiempo de un texto que se escribe. Avisa solo a quien lo pinta: el resto de la página no
 * se entera de cada letra. Nunca hay más de un temporizador activo.
 */
export class Escritor implements Escritura {
  readonly #guion: Guion
  readonly #alTerminar: () => void
  readonly #oyentes = new Set<() => void>()
  readonly #temporizador: Temporizador
  #velocidad: number
  #visibles = 0

  constructor(guion: Guion, velocidad: number, alTerminar: () => void) {
    this.#guion = guion
    this.#velocidad = velocidad
    this.#alTerminar = alTerminar
    this.#temporizador = new Temporizador(velocidad)
    this.#visibles = visiblesEn(guion, 0)
    this.#programar(0)
  }

  readonly obtenerVisibles = (): number => this.#visibles

  readonly suscribir = (oyente: () => void): (() => void) => {
    const avisar = () => oyente()
    this.#oyentes.add(avisar)
    return () => {
      this.#oyentes.delete(avisar)
    }
  }

  pausar(): void {
    this.#temporizador.pausar()
  }

  reanudar(): void {
    this.#temporizador.reanudar()
  }

  cambiarVelocidad(velocidad: number): void {
    this.#velocidad = velocidad
    this.#temporizador.cambiarVelocidad(velocidad)
  }

  cancelar(): void {
    this.#temporizador.cancelar()
  }

  #programar(ms: number): void {
    const { cortes, duracionMs } = this.#guion
    const proximo = cortes.find((corte) => corte.ms > ms)?.ms ?? duracionMs
    // Lo que cae dentro del mismo cuadro sale junto.
    const siguiente = Math.min(Math.max(proximo, ms + CUADRO_MS * this.#velocidad), duracionMs)
    // Si el navegador se atrasa, el texto se pone al día y no se alarga.
    this.#temporizador.programar(siguiente - ms, (atraso) => this.#avanzar(siguiente + atraso))
  }

  #avanzar(ms: number): void {
    const visibles = visiblesEn(this.#guion, ms)
    if (ms >= this.#guion.duracionMs) {
      this.#mostrar(visibles)
      this.#alTerminar()
      return
    }
    // Antes de avisar: un oyente puede pausar o cancelar sin dejar nada colgado.
    this.#programar(ms)
    this.#mostrar(visibles)
  }

  #mostrar(visibles: number): void {
    if (visibles === this.#visibles) return
    this.#visibles = visibles
    for (const oyente of [...this.#oyentes]) oyente()
  }
}
