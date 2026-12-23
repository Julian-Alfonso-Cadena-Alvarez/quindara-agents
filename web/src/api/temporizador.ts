/** Un `setTimeout` mayor se dispara de inmediato. */
const MAXIMO = 2 ** 31 - 1

/** Una sola espera que se puede pausar, reanudar y acelerar a mitad de camino. */
export class Temporizador {
  #id: ReturnType<typeof setTimeout> | undefined
  #accion: ((atrasoMs: number) => void) | undefined
  /** Lo que falta, a velocidad 1. */
  #restanteMs = 0
  #inicio = 0
  #velocidad: number

  constructor(velocidad: number) {
    this.#velocidad = velocidad
  }

  /** Reemplaza la espera anterior. La acción recibe cuánto se pasó el reloj, a velocidad 1. */
  programar(ms: number, accion: (atrasoMs: number) => void): void {
    this.cancelar()
    this.#restanteMs = ms
    this.#accion = accion
    this.reanudar()
  }

  pausar(): void {
    if (this.#id === undefined) return
    clearTimeout(this.#id)
    this.#id = undefined
    this.#restanteMs = Math.max(0, this.#restanteMs - this.#transcurridoMs())
  }

  reanudar(): void {
    if (this.#id !== undefined || this.#accion === undefined) return
    const accion = this.#accion
    this.#inicio = performance.now()
    this.#id = setTimeout(
      () => {
        const atraso = Math.max(0, this.#transcurridoMs() - this.#restanteMs)
        this.#id = undefined
        this.#accion = undefined
        accion(atraso)
      },
      Math.min(this.#restanteMs / this.#velocidad, MAXIMO),
    )
  }

  /** Lo transcurrido cuenta con la velocidad anterior y lo que falta, con la nueva. */
  cambiarVelocidad(velocidad: number): void {
    const corria = this.#id !== undefined
    this.pausar()
    this.#velocidad = velocidad
    if (corria) this.reanudar()
  }

  cancelar(): void {
    clearTimeout(this.#id)
    this.#id = undefined
    this.#accion = undefined
  }

  #transcurridoMs(): number {
    return (performance.now() - this.#inicio) * this.#velocidad
  }
}
