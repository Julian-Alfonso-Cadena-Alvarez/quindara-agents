import estilos from './Puntos.module.css'

/** Alguien está por responder. Decorativo: quien los usa lo dice con palabras. */
export function Puntos() {
  return (
    <span className={estilos.puntos} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  )
}
