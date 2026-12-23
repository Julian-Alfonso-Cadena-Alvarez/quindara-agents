import { RUTAS } from '../api/rutas.ts'
import { usePagina } from '../api/usePagina.ts'
import { HojaMensaje } from '../components/templates/HojaMensaje.tsx'
import { PlantillaInicio } from '../components/templates/PlantillaInicio.tsx'
import { TEXTOS } from '../contenido/textos.ts'

export function NoExiste() {
  const { pagina, titulo, texto, volver } = TEXTOS.noExiste
  usePagina(pagina)
  return (
    <PlantillaInicio>
      <HojaMensaje>
        <h1 tabIndex={-1}>{titulo}</h1>
        <p>
          {texto} <a href={RUTAS.inicio}>{volver}</a>
        </p>
      </HojaMensaje>
    </PlantillaInicio>
  )
}
