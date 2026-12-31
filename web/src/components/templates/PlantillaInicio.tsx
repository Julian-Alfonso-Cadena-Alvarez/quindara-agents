import type { ReactNode } from 'react'

import estilos from './PlantillaInicio.module.css'

/** Franjas a todo el ancho, una debajo de otra. */
export function PlantillaInicio({ children }: { children: ReactNode }) {
  return <main className={estilos.hoja}>{children}</main>
}
