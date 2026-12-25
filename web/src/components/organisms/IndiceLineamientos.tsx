import { idSeccion } from '../../api/rutas.ts'
import type { Documento } from '../../contenido/lineamientos.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import estilos from './IndiceLineamientos.module.css'

interface Props {
  documentos: readonly Documento[]
  /** `id` de la sección a la que se llegó. */
  actual: string
}

export function IndiceLineamientos({ documentos, actual }: Props) {
  return (
    <nav className={estilos.indice} aria-label={TEXTOS.lineamientos.indice}>
      <ul className={estilos.documentos}>
        {documentos.map(({ codigo, titulo, secciones }) => (
          <li key={codigo}>
            <a className={estilos.documento} href={`#${codigo}`}>
              {titulo}
            </a>
            <ul className={estilos.secciones}>
              {secciones.map((seccion) => {
                const id = idSeccion(codigo, seccion.ancla)
                return (
                  <li key={id}>
                    <a
                      className={estilos.seccion}
                      href={`#${id}`}
                      aria-current={id === actual ? 'location' : undefined}
                    >
                      {seccion.titulo}
                    </a>
                  </li>
                )
              })}
            </ul>
          </li>
        ))}
      </ul>
    </nav>
  )
}
