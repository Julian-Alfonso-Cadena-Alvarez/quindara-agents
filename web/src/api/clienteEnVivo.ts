import { leerRestantes, type Restantes } from './acceso.ts'
import { Escritor } from './escritor.ts'
import { guionRespuesta } from './escritura.ts'
import { NOMBRES_EVENTOS, type EventoAgente, type NombreEvento } from './eventos.ts'
import type { EstadoFuente, FuenteEventos, Paso } from './fuente.ts'
import { LectorSse, type MensajeSse } from './sse.ts'
import { validarEvento } from './validacion.ts'

export type CausaEnVivo = 'api_apagada' | 'rechazada' | 'incompleta'

/** Falla del chat en vivo. El mensaje se puede mostrar. */
export class ErrorEnVivo extends Error {
  override name = 'ErrorEnVivo'
  readonly causa: CausaEnVivo

  constructor(causa: CausaEnVivo, mensaje: string, opciones?: ErrorOptions) {
    super(mensaje, opciones)
    this.causa = causa
  }
}

export interface EstadoEnVivo extends EstadoFuente {
  /** Nuevo en cada conversación. También autoriza la descarga de certificados. */
  readonly sessionId: string
  /** `null` si la API no pone topes. */
  readonly restantes: Restantes | null
}

export interface OpcionesEnVivo {
  apiUrl: string
  personaId: number
  /** Código de acceso; `null` en desarrollo local. */
  codigo?: string | null
  /** Lo que quedaba al entrar. */
  restantes?: Restantes | null
  /** `false`: la respuesta se muestra completa apenas llega. */
  escribir?: boolean
}

export function urlApi(apiUrl: string, ruta: string): string {
  return apiUrl.replace(/\/+$/, '') + ruta
}

export function errorSinConexion(cause: unknown): ErrorEnVivo {
  return new ErrorEnVivo(
    'api_apagada',
    'No hay conexión con la API. Revisa que esté encendida y vuelve a intentarlo.',
    { cause },
  )
}

function errorHttp(estado: number): ErrorEnVivo {
  if (estado >= 502 && estado <= 504) return errorSinConexion(estado)
  const mensaje =
    estado === 403
      ? 'La API rechazó la sesión. Empieza otra conversación.'
      : `La API respondió con un error (HTTP ${estado}).`
  return new ErrorEnVivo('rechazada', mensaje)
}

function leerEvento({ evento, datos }: MensajeSse): EventoAgente | null {
  // Un evento que la página no conoce no debe tumbar la conversación.
  if (!NOMBRES_EVENTOS.includes(evento as NombreEvento)) return null
  return validarEvento(evento, JSON.parse(datos))
}

/**
 * Conversación en vivo por SSE sobre POST. `iniciar` abre una conversación vacía y cada `enviar`
 * agrega un turno. Nunca hay más de una petición activa.
 */
export class ClienteEnVivo implements FuenteEventos<EstadoEnVivo> {
  readonly #opciones: OpcionesEnVivo
  readonly #oyentes = new Set<() => void>()
  #estado: EstadoEnVivo
  #peticion: AbortController | undefined
  #signal: AbortSignal | undefined
  #turnos = 0
  /** La respuesta llega completa: solo la página la va mostrando por partes. */
  #escritor: Escritor | undefined

  constructor(opciones: OpcionesEnVivo) {
    this.#opciones = opciones
    this.#estado = {
      fase: 'inactivo',
      pasos: [],
      escribiendo: null,
      error: null,
      sessionId: crypto.randomUUID(),
      restantes: opciones.restantes ?? null,
    }
  }

  readonly obtenerEstado = (): EstadoEnVivo => this.#estado

  readonly suscribir = (oyente: () => void): (() => void) => {
    const avisar = () => oyente()
    this.#oyentes.add(avisar)
    return () => {
      this.#oyentes.delete(avisar)
    }
  }

  readonly iniciar = (signal?: AbortSignal): void => {
    this.#abortar()
    this.#detenerEscritura()
    this.#signal?.removeEventListener('abort', this.cancelar)
    this.#signal = signal
    signal?.addEventListener('abort', this.cancelar)
    this.#turnos = 0
    this.#cambiar({
      fase: signal?.aborted ? 'cancelado' : 'inactivo',
      pasos: [],
      escribiendo: null,
      error: null,
      sessionId: crypto.randomUUID(),
      restantes: this.#alEmpezar(),
    })
  }

  /** Empieza otra conversación, con sesión nueva y la misma señal de cancelación. */
  readonly reiniciar = (): void => this.iniciar(this.#signal)

  /** Detiene la respuesta en curso y conserva lo ya recibido. */
  readonly cancelar = (): void => {
    // Una respuesta que ya llegó queda completa.
    if (this.#escritor) {
      this.#detenerEscritura()
      this.#cambiar({ escribiendo: null })
    }
    if (this.#estado.fase !== 'en_curso') return
    this.#abortar()
    this.#cambiar({ fase: 'cancelado' })
  }

  /** Envía un mensaje y va publicando los eventos. No rechaza: los fallos quedan en el estado. */
  readonly enviar = async (texto: string): Promise<void> => {
    const mensaje = texto.trim()
    if (mensaje === '' || this.#estado.fase === 'en_curso' || this.#signal?.aborted) return
    const peticion = new AbortController()
    this.#peticion = peticion
    const turno = this.#turnos++
    this.#detenerEscritura()
    this.#cambiar({ fase: 'en_curso', escribiendo: null, error: null })
    this.#agregar({ tipo: 'mensaje_usuario', turno, texto: mensaje })
    try {
      const completa = await this.#recibir(mensaje, turno, peticion.signal)
      if (peticion.signal.aborted) return
      if (!completa) {
        throw new ErrorEnVivo(
          'incompleta',
          'La respuesta se cortó antes de terminar. Vuelve a enviar el mensaje.',
        )
      }
      this.#cambiar({ fase: 'terminado' })
    } catch (causa) {
      if (peticion.signal.aborted) return
      const error =
        causa instanceof ErrorEnVivo
          ? causa
          : new ErrorEnVivo('incompleta', 'La API envió una respuesta que no se pudo leer.', {
              cause: causa,
            })
      this.#cambiar({ fase: 'error', error })
    } finally {
      // Cierra la conexión también si el flujo se abandona por un evento inválido.
      peticion.abort()
      if (this.#peticion === peticion) this.#peticion = undefined
    }
  }

  /** Devuelve si llegó un evento final (`respuesta` o `sin_cupo`). */
  async #recibir(mensaje: string, turno: number, signal: AbortSignal): Promise<boolean> {
    const { apiUrl, personaId, codigo } = this.#opciones
    let respuesta: Response
    try {
      respuesta = await fetch(urlApi(apiUrl, '/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({
          session_id: this.#estado.sessionId,
          canal: 'clientes',
          persona_id: personaId,
          mensaje,
          ...(codigo && { codigo_acceso: codigo }),
        }),
        signal,
      })
    } catch (causa) {
      throw errorSinConexion(causa)
    }
    if (!respuesta.ok) throw errorHttp(respuesta.status)
    const restantes = leerRestantes(respuesta.headers)
    if (restantes) this.#cambiar({ restantes })
    if (respuesta.body === null) return false

    const flujo = respuesta.body.getReader()
    const lector = new LectorSse()
    let completa = false
    for (;;) {
      let trozo: ReadableStreamReadResult<Uint8Array>
      try {
        trozo = await flujo.read()
      } catch {
        return completa // conexión cortada: solo importa si faltaba la respuesta
      }
      if (trozo.done || signal.aborted) return completa
      for (const crudo of lector.leer(trozo.value)) {
        const evento = leerEvento(crudo)
        if (evento === null) continue
        completa ||= evento.evento === 'respuesta' || evento.evento === 'sin_cupo'
        if (evento.evento === 'respuesta') this.#escribir(evento.datos.texto)
        this.#agregar({ tipo: 'evento', turno, evento })
        // Un oyente pudo cancelar al recibirlo.
        if (signal.aborted) return completa
      }
    }
  }

  /** Una conversación nueva recupera sus mensajes; los del código no. */
  #alEmpezar(): Restantes | null {
    const inicial = this.#opciones.restantes ?? null
    const codigo = this.#estado.restantes?.codigo
    return inicial && codigo !== undefined ? { ...inicial, codigo } : inicial
  }

  #abortar(): void {
    this.#peticion?.abort()
    this.#peticion = undefined
  }

  /** Quien pinta la respuesta la recibe ya con su escritura: nunca aparece completa por un instante. */
  #escribir(texto: string): void {
    const guion = guionRespuesta(texto)
    if (this.#opciones.escribir === false || guion.duracionMs === 0) return
    this.#detenerEscritura()
    this.#escritor = new Escritor(guion, 1, () => {
      this.#escritor = undefined
      this.#cambiar({ escribiendo: null })
    })
    this.#estado = {
      ...this.#estado,
      escribiendo: { tipo: 'respuesta', escritura: this.#escritor },
    }
  }

  #detenerEscritura(): void {
    this.#escritor?.cancelar()
    this.#escritor = undefined
  }

  #agregar(paso: Paso): void {
    this.#cambiar({ pasos: [...this.#estado.pasos, paso] })
  }

  #cambiar(cambios: Partial<EstadoEnVivo>): void {
    this.#estado = { ...this.#estado, ...cambios }
    for (const oyente of [...this.#oyentes]) oyente()
  }
}
