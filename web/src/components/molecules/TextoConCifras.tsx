import { separarCifras } from '../../contenido/cifras.ts'
import { Cifra } from '../atoms/Cifra.tsx'

/** Resalta montos y fechas al pintar. El texto visible es idéntico al recibido. */
export function TextoConCifras({ texto }: { texto: string }) {
  return separarCifras(texto).map((trozo, i) =>
    trozo.cifra ? <Cifra key={i}>{trozo.texto}</Cifra> : trozo.texto,
  )
}
