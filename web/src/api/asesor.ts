import type { Acuerdo } from './acuerdo.ts'
import { errorSinConexion, ErrorEnVivo, urlApi } from './clienteEnVivo.ts'
import { validarAcuerdo } from './validacion.ts'

export type Decision = 'aprobar' | 'rechazar'

/** La sesión va en la cabecera, nunca en la URL: solo ella ve y decide lo que pidió. */
async function pedir(
  apiUrl: string,
  ruta: string,
  sessionId: string,
  init?: RequestInit,
): Promise<Response> {
  try {
    return await fetch(urlApi(apiUrl, ruta), {
      ...init,
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': sessionId },
    })
  } catch (causa) {
    init?.signal?.throwIfAborted()
    throw errorSinConexion(causa)
  }
}

async function leer(respuesta: Response): Promise<Acuerdo> {
  if (!respuesta.ok) {
    throw new ErrorEnVivo('rechazada', `No se encontró la solicitud (HTTP ${respuesta.status}).`)
  }
  return validarAcuerdo(await respuesta.json())
}

export async function verAcuerdo(
  apiUrl: string,
  id: number,
  sessionId: string,
  signal?: AbortSignal,
): Promise<Acuerdo> {
  return leer(await pedir(apiUrl, `/acuerdos/${id}`, sessionId, { signal }))
}

/** Si ya estaba decidido, devuelve lo que se decidió antes. */
export async function decidirAcuerdo(
  apiUrl: string,
  id: number,
  sessionId: string,
  decision: Decision,
  signal?: AbortSignal,
): Promise<Acuerdo> {
  const respuesta = await pedir(apiUrl, `/acuerdos/${id}/aprobar`, sessionId, {
    method: 'POST',
    body: JSON.stringify({ decision }),
    signal,
  })
  return respuesta.status === 409 ? verAcuerdo(apiUrl, id, sessionId, signal) : leer(respuesta)
}
