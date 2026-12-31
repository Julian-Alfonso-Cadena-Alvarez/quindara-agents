import { useId } from 'react'

import { INICIO } from '../../contenido/inicio.ts'
import { ListaDatos } from '../molecules/ListaDatos.tsx'
import estilos from './HojaTecnica.module.css'

const { encuentras, construida } = INICIO

/** Qué muestra la demo y con qué está hecha, en una hoja montada sobre la portada. */
export function HojaTecnica({ enVivo }: { enVivo: boolean }) {
  const id = useId()
  const lista = enVivo ? [...encuentras.lista, encuentras.enVivo] : encuentras.lista
  return (
    <div className={estilos.lugar}>
      <div className={estilos.hoja}>
        <section className={estilos.parte} aria-labelledby={`${id}-encuentras`}>
          <h2 id={`${id}-encuentras`} className={estilos.titulo}>
            {encuentras.titulo}
          </h2>
          <ul className={estilos.lista}>
            {lista.map((texto) => (
              <li key={texto}>{texto}</li>
            ))}
          </ul>
        </section>
        <section
          className={`${estilos.parte} ${estilos.construida}`}
          aria-labelledby={`${id}-construida`}
        >
          <h2 id={`${id}-construida`} className={estilos.titulo}>
            {construida.titulo}
          </h2>
          <ListaDatos datos={construida.lista} />
          <p>{construida.porQue}</p>
        </section>
      </div>
    </div>
  )
}
