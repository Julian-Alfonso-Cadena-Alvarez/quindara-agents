import estilos from './Icono.module.css'

const TRAZOS = {
  reproducir: 'M6 4l13 8-13 8z',
  pausar: 'M6 4h4v16H6zM14 4h4v16h-4z',
  reiniciar: 'M4 4h3v16H4zM20 4v16L8 12z',
  final: 'M17 4h3v16h-3zM4 4l12 8-12 8z',
} as const

export type NombreIcono = keyof typeof TRAZOS

/** Decorativo: el texto del botón lo describe. */
export function Icono({ nombre }: { nombre: NombreIcono }) {
  return (
    <svg className={estilos.icono} viewBox="0 0 24 24" aria-hidden="true">
      <path d={TRAZOS[nombre]} />
    </svg>
  )
}
