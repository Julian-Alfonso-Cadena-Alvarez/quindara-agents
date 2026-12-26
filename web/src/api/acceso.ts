import { urlApi } from './clienteEnVivo.ts'
import { MOTIVOS_SIN_CUPO, type MotivoSinCupo } from './eventos.ts'

/** Mensajes que le quedan a la persona. */
export interface Restantes {
  readonly codigo: number
  readonly conversacion: number
}

/** Permiso para chatear. `codigo` es `null` solo en desarrollo local, donde no se pide. */
export interface Acceso {
  readonly codigo: string | null
  readonly restantes: Restantes | null
}

export type ModoApi = 'on' | 'off' | 'local'

/** El plan gratis apaga la API sin uso: la primera petición la despierta y puede tardar. */
const ESPERA_MAXIMA_MS = 180_000
const REINTENTO_MS = 3_000

const pausa = (ms: number, signal: AbortSignal) =>
  new Promise<void>((listo) => {
    const reloj = setTimeout(listo, ms)
    signal.addEventListener('abort', () => {
      clearTimeout(reloj)
      listo()
    })
  })

/** Insiste hasta que la API responda. `null` si no respondió a tiempo o se canceló. */
export async function despertarApi(apiUrl: string, signal: AbortSignal): Promise<ModoApi | null> {
  const limite = Date.now() + ESPERA_MAXIMA_MS
  const plazo = AbortSignal.any([signal, AbortSignal.timeout(ESPERA_MAXIMA_MS)])
  while (!signal.aborted && Date.now() < limite) {
    try {
      const respuesta = await fetch(urlApi(apiUrl, '/health'), { signal: plazo })
      if (respuesta.ok) {
        const { modo_en_vivo: modo } = (await respuesta.json()) as { modo_en_vivo?: unknown }
        return modo === 'on' || modo === 'local' ? modo : 'off'
      }
    } catch {
      // Todavía apagada, o respondió el proxy mientras arranca.
    }
    if (!signal.aborted) await pausa(REINTENTO_MS, signal)
  }
  return null
}

/** Render la apaga tras 15 minutos sin uso: antes de eso, lo último que dijo sigue valiendo. */
const VIGENCIA_MS = 10 * 60_000

let ultima: { apiUrl: string; respuesta: Promise<ModoApi | null>; hasta: number } | null = null

/**
 * Despierta la API sin repetir el trabajo: la página la llama al abrirse y la entrada al chat se
 * une a esa misma espera. Si no respondió o estaba apagada, la próxima llamada vuelve a preguntar.
 */
export function prepararApi(apiUrl: string): Promise<ModoApi | null> {
  if (ultima?.apiUrl === apiUrl && Date.now() < ultima.hasta) return ultima.respuesta
  const respuesta = despertarApi(apiUrl, new AbortController().signal)
  const esta = { apiUrl, respuesta, hasta: Infinity }
  ultima = esta
  void respuesta.then((modo) => {
    esta.hasta = modo === 'on' || modo === 'local' ? Date.now() + VIGENCIA_MS : 0
  })
  return respuesta
}

/** Comprueba el código sin gastar mensajes. `null` si no hubo conexión. */
export async function entrarConCodigo(
  apiUrl: string,
  codigo: string,
): Promise<Acceso | MotivoSinCupo | null> {
  try {
    const respuesta = await fetch(urlApi(apiUrl, '/acceso'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ codigo_acceso: codigo }),
    })
    // Más largo de lo que acepta la API: tampoco es un código.
    if (respuesta.status === 422) return 'codigo_invalido'
    const datos = (await respuesta.json()) as Record<string, unknown>
    if (respuesta.ok) {
      return {
        codigo,
        restantes: {
          codigo: Number(datos.restantes_codigo),
          conversacion: Number(datos.restantes_conversacion),
        },
      }
    }
    return MOTIVOS_SIN_CUPO.find((motivo) => motivo === datos.motivo) ?? null
  } catch {
    return null
  }
}

/** Lo que queda según la respuesta de `/chat`; `null` si la API no pone topes. */
export function leerRestantes(cabeceras: Headers): Restantes | null {
  const codigo = cabeceras.get('X-Restantes-Codigo')
  const conversacion = cabeceras.get('X-Restantes-Conversacion')
  if (codigo === null || conversacion === null) return null
  return { codigo: Number(codigo), conversacion: Number(conversacion) }
}
