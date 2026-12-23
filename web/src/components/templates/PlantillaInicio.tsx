import type { ReactNode } from 'react'

import estilos from './PlantillaInicio.module.css'

/** Una sola hoja con todas las secciones. */
export function PlantillaInicio({ children }: { children: ReactNode }) {
  return <main className={estilos.hoja}>{children}</main>
}
