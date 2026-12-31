import estilos from './Cifra.module.css'

/** Un monto o una fecha: resalta y no se parte entre dos líneas mientras quepa en una. */
export function Cifra({ children }: { children: string }) {
  return <strong className={estilos.cifra}>{children}</strong>
}
