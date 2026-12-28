import estilos from './Retrato.module.css'

/** Quien conversa, como cliente o en el papel de asesor, que lleva carné. Decorativo. */
export function Retrato({ rol }: { rol: 'cliente' | 'asesor' }) {
  return (
    <svg
      className={rol === 'asesor' ? `${estilos.retrato} ${estilos.asesor}` : estilos.retrato}
      viewBox="0 0 48 48"
      aria-hidden="true"
    >
      <circle className={estilos.fondo} cx="24" cy="24" r="24" />
      <circle cx="24" cy="17" r="7.5" />
      <path d="M9.5 39.5a14.5 13.5 0 0 1 29 0z" />
      {rol === 'asesor' && (
        <>
          <path className={estilos.trazo} d="M20 26.5l4 5 4-5" />
          <rect className={estilos.fondo} x="20" y="31" width="8" height="8.5" rx="1.5" />
        </>
      )}
    </svg>
  )
}
