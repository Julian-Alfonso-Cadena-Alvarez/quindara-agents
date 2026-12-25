import { RUTAS, type Pagina } from '../../api/rutas.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import estilos from './Menu.module.css'

const PAGINAS: readonly Pagina[] = ['inicio', 'demo', 'lineamientos']

export function Menu({ activa }: { activa: Pagina | null }) {
  return (
    <nav aria-label={TEXTOS.menu.titulo}>
      <ul className={estilos.lista}>
        {PAGINAS.map((pagina) => (
          <li key={pagina}>
            <a
              className={estilos.enlace}
              href={RUTAS[pagina]}
              aria-current={pagina === activa ? 'page' : undefined}
            >
              {TEXTOS.menu[pagina]}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
