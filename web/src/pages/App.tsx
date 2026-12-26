import { lazy, Suspense, useEffect, type ComponentType } from 'react'

import { huboNavegacion, interceptarEnlaces, useRuta } from '../api/rutas.ts'
import { PlantillaSitio } from '../components/templates/PlantillaSitio.tsx'
import { NoExiste } from './NoExiste.tsx'

/** Cada página se descarga solo al abrirla. */
function pagina(importar: () => Promise<ComponentType>) {
  return lazy(async () => {
    try {
      return { default: await importar() }
    } catch (causa) {
      // Tras publicar otra versión, el archivo de la anterior ya no existe: recargar trae la nueva.
      // Solo si se llegó navegando; si falla recién cargada, recargar otra vez no ayuda.
      if (!huboNavegacion()) throw causa
      window.location.reload()
      return new Promise<never>(() => {})
    }
  })
}

const Inicio = pagina(async () => (await import('./Inicio.tsx')).Inicio)
const Demo = pagina(async () => (await import('./Demo.tsx')).Demo)
const Lineamientos = pagina(async () => (await import('./Lineamientos.tsx')).Lineamientos)

export function App() {
  const ruta = useRuta()
  useEffect(interceptarEnlaces, [])
  return (
    <PlantillaSitio activa={ruta.pagina}>
      <Suspense fallback={null}>
        {ruta.pagina === 'inicio' && <Inicio />}
        {ruta.pagina === 'demo' && <Demo />}
        {ruta.pagina === 'lineamientos' && <Lineamientos />}
        {ruta.pagina === null && <NoExiste />}
      </Suspense>
    </PlantillaSitio>
  )
}
