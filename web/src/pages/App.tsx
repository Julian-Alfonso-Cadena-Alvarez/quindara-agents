import { lazy, Suspense, useEffect, type ComponentType } from 'react'

import { huboNavegacion, interceptarEnlaces, useRuta } from '../api/rutas.ts'
import { Relevo } from '../components/atoms/Relevo.tsx'
import { MarcoPagina } from '../components/templates/MarcoPagina.tsx'
import { PlantillaSitio } from '../components/templates/PlantillaSitio.tsx'
import estilos from './App.module.css'
import { NoExiste } from './NoExiste.tsx'

/** Cada página se descarga solo al abrirla. */
function pagina<P extends object>(importar: () => Promise<ComponentType<P>>) {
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

/** En cualquier página: así el chat en vivo ya está despierto cuando alguien lo elige. */
function despertarChat() {
  const apiUrl = import.meta.env.VITE_API_URL
  // Si falla no se avisa: quien entre al chat verá el error y podrá reintentar.
  if (apiUrl) import('../api/acceso.ts').then((m) => m.prepararApi(apiUrl)).catch(() => {})
}

export function App() {
  const ruta = useRuta()
  useEffect(interceptarEnlaces, [])
  useEffect(despertarChat, [])
  return (
    <PlantillaSitio activa={ruta.pagina}>
      {/* Por fuera del relevo: la entrada empieza cuando la página ya se descargó. */}
      <Suspense fallback={null}>
        <Relevo clave={ruta.pagina ?? 'no-existe'} className={estilos.pagina}>
          <MarcoPagina pagina={ruta.pagina}>
            {ruta.pagina === 'inicio' && <Inicio />}
            {ruta.pagina === 'demo' && <Demo parametros={ruta.parametros} />}
            {ruta.pagina === 'lineamientos' && <Lineamientos />}
            {ruta.pagina === null && <NoExiste />}
          </MarcoPagina>
        </Relevo>
      </Suspense>
    </PlantillaSitio>
  )
}
