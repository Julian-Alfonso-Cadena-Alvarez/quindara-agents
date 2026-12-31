import estilos from './Icono.module.css'

const TRAZOS = {
  reproducir: 'M6 4l13 8-13 8z',
  pausar: 'M6 4h4v16H6zM14 4h4v16h-4z',
  reiniciar: 'M4 4h3v16H4zM20 4v16L8 12z',
  final: 'M17 4h3v16h-3zM4 4l12 8-12 8z',
  documento: 'M5 2.5h6.5l4 4v11H5zM11.5 2.5v4h4M7.5 10.5H13M7.5 13.5H13',
  herramienta:
    'M12.5 3a4.5 4.5 0 0 0-4.3 6L3 14.2 5.8 17 11 11.8a4.5 4.5 0 0 0 5.7-5.6L14 8.8 11.2 6l2.6-2.7z',
  abrir: 'M5 7.5l5 5 5-5',
} as const

export type NombreIcono = keyof typeof TRAZOS

/** Los de línea, con su grosor; los demás son rellenos. */
const GROSORES: Partial<Record<NombreIcono, number>> = {
  documento: 1.6,
  herramienta: 1.6,
  abrir: 2,
}

/** Decorativo: el texto que lo acompaña lo describe. */
export function Icono({ nombre }: { nombre: NombreIcono }) {
  const grosor = GROSORES[nombre]
  return (
    <svg
      className={grosor ? `${estilos.icono} ${estilos.linea}` : estilos.icono}
      viewBox={grosor ? '0 0 20 20' : '0 0 24 24'}
      strokeWidth={grosor}
      aria-hidden="true"
    >
      <path d={TRAZOS[nombre]} />
    </svg>
  )
}
