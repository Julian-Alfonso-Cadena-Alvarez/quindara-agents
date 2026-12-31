import { useEffect } from 'react'

import { mostrarSeccion } from '../api/desplazar.ts'
import { useAncla } from '../api/rutas.ts'
import { usePagina } from '../api/usePagina.ts'
import { DocumentoLineamientos } from '../components/organisms/DocumentoLineamientos.tsx'
import { IndiceLineamientos } from '../components/organisms/IndiceLineamientos.tsx'
import { PlantillaLineamientos } from '../components/templates/PlantillaLineamientos.tsx'
import { LINEAMIENTOS } from '../contenido/lineamientos.ts'
import { TEXTOS } from '../contenido/textos.ts'

const { pagina, titulo, aviso, origen } = TEXTOS.lineamientos

/** Las reglas que lee el agente. `/lineamientos#requisitos/tiempo-de-respuesta` abre en esa sección. */
export function Lineamientos() {
  usePagina(pagina)
  const ancla = useAncla('lineamientos')

  // El navegador busca el ancla antes de que la página se pinte: aquí se repite cuando ya existe.
  useEffect(() => {
    const destino = ancla === '' ? null : document.getElementById(ancla)
    if (destino === null) return
    mostrarSeccion(destino)
    destino.querySelector<HTMLElement>('h2, h3')?.focus({ preventScroll: true })
  }, [ancla])

  return (
    <PlantillaLineamientos
      titulo={titulo}
      aviso={aviso}
      origen={origen}
      indice={<IndiceLineamientos documentos={LINEAMIENTOS} actual={ancla} />}
    >
      {LINEAMIENTOS.map((documento) => (
        <DocumentoLineamientos key={documento.codigo} documento={documento} actual={ancla} />
      ))}
    </PlantillaLineamientos>
  )
}
