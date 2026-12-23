import type { Grabacion, ResumenGrabacion } from './grabacion.ts'
import {
  ErrorDescarga,
  ErrorGrabacion,
  validarGrabacion,
  validarId,
  validarIndice,
} from './validacion.ts'

/** Dirección pública de un archivo de `recordings/`. */
export const urlArchivo = (archivo: string) => `${import.meta.env.BASE_URL}recordings/${archivo}`

async function pedirJson(archivo: string, signal?: AbortSignal): Promise<unknown> {
  let respuesta: Response
  try {
    respuesta = await fetch(urlArchivo(archivo), { signal })
  } catch (causa) {
    // Una cancelación no es un fallo: se propaga tal cual.
    signal?.throwIfAborted()
    throw new ErrorDescarga(`No se pudo descargar "${archivo}". Revisa la conexión.`, {
      cause: causa,
    })
  }
  if (!respuesta.ok) {
    throw new ErrorDescarga(`No se pudo descargar "${archivo}" (HTTP ${respuesta.status}).`)
  }
  try {
    return await respuesta.json()
  } catch (causa) {
    signal?.throwIfAborted()
    // También pasa si el hosting responde la página principal en lugar de un 404.
    throw new ErrorGrabacion(`"${archivo}" no existe o no es un JSON válido.`, { cause: causa })
  }
}

/** Lista de grabaciones disponibles; vacía si todavía no hay ninguna. */
export async function cargarIndice(signal?: AbortSignal): Promise<ResumenGrabacion[]> {
  return validarIndice(await pedirJson('index.json', signal))
}

/** Descarga y valida `recordings/{id}.json`. */
export async function cargarGrabacion(id: string, signal?: AbortSignal): Promise<Grabacion> {
  const grabacion = validarGrabacion(await pedirJson(`${validarId(id)}.json`, signal))
  if (grabacion.id !== id) {
    throw new ErrorGrabacion(`Grabación inválida: "${id}.json" contiene el id "${grabacion.id}".`)
  }
  return grabacion
}
