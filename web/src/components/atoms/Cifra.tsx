import estilos from './Cifra.module.css'

/** Un monto o una fecha: resalta y nunca se parte entre dos líneas. */
export function Cifra({ children }: { children: string }) {
  return <strong className={estilos.cifra}>{children}</strong>
}
