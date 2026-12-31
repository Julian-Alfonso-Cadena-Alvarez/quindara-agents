import type { CSSProperties } from 'react'

import { RUTAS, type Pagina } from '../../api/rutas.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import estilos from './Menu.module.css'

const PAGINAS: readonly Pagina[] = ['inicio', 'demo', 'lineamientos']

export function Menu({ activa }: { activa: Pagina | null }) {
  const posicion = activa === null ? -1 : PAGINAS.indexOf(activa)
  return (
    <nav
      className={estilos.menu}
      style={{ '--paginas': PAGINAS.length } as CSSProperties}
      aria-label={TEXTOS.menu.titulo}
    >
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
      {/* Una sola raya, que se desliza hasta la página activa. */}
      {posicion >= 0 && (
        <span
          aria-hidden="true"
          className={estilos.raya}
          style={{ transform: `translateX(${posicion * 100}%)` }}
        />
      )}
    </nav>
  )
}
