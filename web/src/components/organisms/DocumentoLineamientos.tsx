import { idSeccion } from '../../api/rutas.ts'
import type { Documento } from '../../contenido/lineamientos.ts'
import estilos from './DocumentoLineamientos.module.css'

interface Props {
  documento: Documento
  /** `id` de la sección a la que se llegó. */
  actual: string
}

export function DocumentoLineamientos({ documento, actual }: Props) {
  const { codigo, titulo, secciones } = documento
  return (
    <article id={codigo} className={estilos.documento}>
      <h2 className={estilos.titulo} tabIndex={-1}>
        {titulo}
      </h2>
      {secciones.map((seccion) => {
        const id = idSeccion(codigo, seccion.ancla)
        return (
          <section
            key={id}
            id={id}
            className={id === actual ? `${estilos.seccion} ${estilos.actual}` : estilos.seccion}
          >
            <h3 className={estilos.subtitulo} tabIndex={-1}>
              {seccion.titulo}
            </h3>
            {seccion.parrafos.map((parrafo) => (
              <p key={parrafo} className={estilos.parrafo}>
                {parrafo}
              </p>
            ))}
          </section>
        )
      })}
    </article>
  )
}
