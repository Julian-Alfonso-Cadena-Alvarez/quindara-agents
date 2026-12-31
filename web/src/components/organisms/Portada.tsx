import { RUTAS } from '../../api/rutas.ts'
import { AUTOR } from '../../contenido/autor.ts'
import { INICIO } from '../../contenido/inicio.ts'
import { EnlaceBoton } from '../atoms/EnlaceBoton.tsx'
import { Autor } from '../molecules/Autor.tsx'
import estilos from './Portada.module.css'

interface Props {
  /** `null` mientras el código no sea público: el botón no aparece. */
  urlCodigo: string | null
}

const textos = INICIO.portada

/** Por qué existe la demo y quién la hizo, antes de hablar de Quindara. */
export function Portada({ urlCodigo }: Props) {
  return (
    <section className={estilos.portada} data-entrada-propia>
      <div className={estilos.quien}>
        <h1 className={estilos.titular} tabIndex={-1}>
          {textos.titular}
        </h1>
        <Autor autor={AUTOR} />
      </div>
      <div className={estilos.porque}>
        <p className={estilos.entrada}>{textos.texto}</p>
        <div className={estilos.acciones}>
          <EnlaceBoton variante="llamado" href={RUTAS.demo}>
            {textos.demo}
          </EnlaceBoton>
          <EnlaceBoton variante="banda" href={`#${INICIO.clientes.ancla}`}>
            {textos.clientes}
          </EnlaceBoton>
          {urlCodigo !== null && (
            <EnlaceBoton variante="banda" href={urlCodigo}>
              {textos.codigo}
            </EnlaceBoton>
          )}
        </div>
      </div>
    </section>
  )
}
