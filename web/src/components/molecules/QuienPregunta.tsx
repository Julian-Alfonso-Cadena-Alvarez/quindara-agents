import { TEXTOS } from '../../contenido/textos.ts'
import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './QuienPregunta.module.css'

/** Reemplaza al selector cuando solo hay un personaje para mostrar. */
export function QuienPregunta({ resumen, nombre }: { resumen: string; nombre: string }) {
  return (
    <p className={estilos.quien}>
      {TEXTOS.personajes.unico}: <strong className={estilos.nombre}>{resumen}</strong>{' '}
      <SoloLector>({nombre})</SoloLector>
    </p>
  )
}
