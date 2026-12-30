import { TURNOS_HISTORIAL, type Historial } from '../../api/historial.ts'
import type { EstadoPaso, Recorrido } from '../../api/recorrido.ts'
import { nombreAgente, TEXTOS } from '../../contenido/textos.ts'
import type { PasoVisible } from './pasosVisibles.ts'

const textos = TEXTOS.recorrido

/** Lo recibe quien elige o quien atiende: consta cuando uno de ellos ya empezó. */
function estadoContexto({ filtro, agente }: Recorrido, cortada: boolean): EstadoPaso {
  if (filtro !== 'en_curso' && filtro !== 'pendiente') return filtro
  if (agente.codigo !== null) return filtro
  return cortada ? 'sin_dato' : 'pendiente'
}

/** Qué recordaba el agente al recibir la pregunta. */
export function pasoDelContexto(
  recorrido: Recorrido,
  { antes }: Historial,
  conOrquestador: boolean,
  cortada: boolean,
): PasoVisible {
  const estado = estadoContexto(recorrido, cortada)
  const recibe = textos.detalleContexto(conOrquestador, TURNOS_HISTORIAL)
  return {
    clave: 'contexto',
    contexto: 'antes',
    titulo: textos.contexto,
    nota: textos.cuenta(antes.length, TURNOS_HISTORIAL),
    estado,
    detalle: {
      datos: antes.map(({ numero, mensaje, agente }) => ({
        nombre: textos.recordada(numero, agente === null ? textos.sinAgente : nombreAgente(agente)),
        valor: mensaje,
      })),
      texto:
        estado === 'sin_dato'
          ? `${recibe} ${cortada ? textos.detalleCortada : textos.detalleSinDato}`
          : recibe,
    },
  }
}

/** Qué recordará en la siguiente. */
export function pasoSiguiente(
  mensaje: string,
  { antes, despues, sinGuardar }: Historial,
  cortada: boolean,
): PasoVisible {
  const comun = {
    clave: 'contexto-siguiente',
    contexto: 'siguiente',
    titulo: textos.contextoSiguiente,
  } as const
  const conserva = textos.detalleSiguiente(TURNOS_HISTORIAL)
  if (cortada) {
    return {
      ...comun,
      nota: textos.cuenta(antes.length, TURNOS_HISTORIAL),
      estado: 'sin_sumar',
      detalle: { texto: textos.detalleSiguienteCortada },
    }
  }
  if (despues === null) {
    const texto = `${textos.contextoPendiente} ${conserva}`
    return { ...comun, estado: 'pendiente', detalle: { texto } }
  }
  const olvidada = antes.find(({ numero }) => despues.every((d) => d.numero !== numero))
  return {
    ...comun,
    nota: textos.cuenta(despues.length, TURNOS_HISTORIAL),
    estado: sinGuardar ? 'sin_sumar' : 'siguiente',
    detalle: sinGuardar
      ? { texto: `${textos.sinGuardar[sinGuardar]} ${textos.detalleSinGuardar}` }
      : {
          datos: [
            { nombre: textos.suma, valor: mensaje },
            ...(olvidada ? [{ nombre: textos.sale, valor: olvidada.mensaje }] : []),
          ],
          texto: conserva,
        },
  }
}
