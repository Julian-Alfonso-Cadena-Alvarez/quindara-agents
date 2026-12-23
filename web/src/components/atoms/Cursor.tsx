import estilos from './Cursor.module.css'

/** Marca dónde va la escritura. Es decorativo y no parpadea. */
export function Cursor() {
  return <span className={estilos.cursor} aria-hidden="true" />
}
