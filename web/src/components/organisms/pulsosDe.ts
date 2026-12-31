import type { Programa } from '../../api/animacion.ts'
import type { PasosVisibles } from './pasosVisibles.ts'
import type { Pulso } from './PulsosRecorrido.tsx'

/** Los pulsos de un lote: uno por cada línea entre dos cajas, para que vaya junto a su dibujo. */
export function pulsosDe(
  programa: Programa,
  { opciones, agente, usadas }: PasosVisibles,
  detenida: boolean,
): Pulso[] {
  const pulsos: Pulso[] = []
  const recorrer = (tramo: number | null, ...claves: string[]) => {
    if (tramo === null) return
    for (const [i, a] of claves.slice(1).entries()) {
      pulsos.push({ id: a, de: claves[i], a, tramo: tramo + i })
    }
  }
  recorrer(programa.orquestador, 'pregunta', 'filtro', 'contexto', 'orquestador')
  if (opciones.length > 0) recorrer(programa.agente, 'orquestador', 'agente')
  else recorrer(programa.agente, 'pregunta', 'filtro', 'contexto', 'agente')
  for (const [i, tramo] of programa.acciones.entries()) {
    const { clave } = usadas[i]
    if (tramo !== null) pulsos.push({ id: clave, de: 'agente', a: clave, tramo, vuelve: true })
  }
  if (detenida) recorrer(programa.final, 'pregunta', 'filtro', 'respuesta')
  else recorrer(programa.final, agente ? 'agente' : 'orquestador', 'salida', 'respuesta')
  recorrer(programa.siguiente, 'respuesta', 'contexto-siguiente')
  return pulsos
}
