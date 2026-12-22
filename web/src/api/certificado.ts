import { errorSinConexion, ErrorEnVivo, urlApi } from './clienteEnVivo.ts'
import type { DatosPorEvento } from './eventos.ts'

const HERRAMIENTA = 'generar_certificado_pdf'
/** Resumen que da la herramienta cuando sí generó el certificado (`tools.py`). */
const RESUMEN_LISTO = 'Certificado listo'

/** Crédito del certificado que generó la herramienta, o `null` si no generó ninguno. */
export function creditoDelCertificado({
  nombre,
  argumentos_sin_pii: argumentos,
  resultado_resumido: resumen,
}: DatosPorEvento['herramienta']): number | null {
  if (nombre !== HERRAMIENTA || !resumen.startsWith(RESUMEN_LISTO)) return null
  const id = Number(argumentos.credito_id)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

/** Pide el PDF con la sesión en la cabecera, nunca en la URL, y lo guarda en el equipo. */
export async function descargarCertificado(
  apiUrl: string,
  creditoId: number,
  sessionId: string,
  signal?: AbortSignal,
): Promise<void> {
  let respuesta: Response
  try {
    respuesta = await fetch(urlApi(apiUrl, `/certificados/${creditoId}`), {
      headers: { 'X-Session-Id': sessionId },
      signal,
    })
  } catch (causa) {
    signal?.throwIfAborted()
    throw errorSinConexion(causa)
  }
  if (!respuesta.ok) {
    throw new ErrorEnVivo(
      'rechazada',
      `No se pudo descargar el certificado (HTTP ${respuesta.status}).`,
    )
  }
  const url = URL.createObjectURL(await respuesta.blob())
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = `certificado-deuda-${creditoId}.pdf`
  enlace.click()
  // En la siguiente tarea: algunos navegadores leen la URL después del clic.
  setTimeout(() => URL.revokeObjectURL(url))
}
