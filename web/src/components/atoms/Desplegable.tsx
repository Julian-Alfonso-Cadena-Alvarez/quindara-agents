import type { ReactNode } from 'react'

import estilos from './Desplegable.module.css'

interface Props<T extends string | number> {
  etiqueta: ReactNode
  valor: T
  opciones: readonly { valor: T; texto: string }[]
  onCambio: (valor: T) => void
}

export function Desplegable<T extends string | number>({
  etiqueta,
  valor,
  opciones,
  onCambio,
}: Props<T>) {
  return (
    <label className={estilos.campo}>
      {etiqueta}
      <select
        className={estilos.lista}
        value={valor}
        onChange={(e) => onCambio(opciones[e.target.selectedIndex].valor)}
      >
        {opciones.map((opcion) => (
          <option key={opcion.valor} value={opcion.valor}>
            {opcion.texto}
          </option>
        ))}
      </select>
    </label>
  )
}
