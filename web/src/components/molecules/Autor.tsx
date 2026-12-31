import type { AUTOR } from '../../contenido/autor.ts'
import { INICIO } from '../../contenido/inicio.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './Autor.module.css'

/** Medida del archivo: el navegador reserva su lugar antes de descargarlo. */
const LADO = 240

/** Quién hizo la demo, sobre la banda. */
export function Autor({ autor }: { autor: typeof AUTOR }) {
  const { foto, perfil } = INICIO.portada
  return (
    <div className={estilos.autor}>
      <img
        className={estilos.foto}
        src={autor.foto}
        alt={foto(autor.nombre)}
        width={LADO}
        height={LADO}
      />
      <div>
        <p className={estilos.nombre}>{autor.nombre}</p>
        <a className={estilos.perfil} href={autor.linkedin} target="_blank" rel="noopener">
          {perfil}
          <SoloLector> {TEXTOS.conversacion.otraPestana}</SoloLector>
        </a>
      </div>
    </div>
  )
}
