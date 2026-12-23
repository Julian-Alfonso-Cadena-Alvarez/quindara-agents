import { separarCifras } from '../../contenido/cifras.ts'
import { Trozos } from './Trozos.tsx'

/** Resalta montos y fechas al pintar. El texto visible es idéntico al recibido. */
export function TextoConCifras({ texto }: { texto: string }) {
  return <Trozos trozos={separarCifras(texto)} />
}
