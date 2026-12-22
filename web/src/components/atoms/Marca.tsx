import estilos from './Marca.module.css'

/** Hoja original y su copia: el mismo dibujo del ícono de la página. */
export function Marca() {
  return (
    <svg className={estilos.marca} viewBox="0 0 32 32" aria-hidden="true">
      <path className={estilos.hoja} d="M3 5h15v22H3z" />
      <path className={estilos.copia} d="M20 5h9v22h-9z" />
      <path className={estilos.renglones} d="M7 11h7M7 16h7M7 21h4" />
    </svg>
  )
}
