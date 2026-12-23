import type { Trozo } from '../../contenido/cifras.ts'
import { Cifra } from '../atoms/Cifra.tsx'

export function Trozos({ trozos }: { trozos: readonly Trozo[] }) {
  return trozos.map(({ texto, cifra }, i) => (cifra ? <Cifra key={i}>{texto}</Cifra> : texto))
}
