import { useCallback } from 'react'

import type { Acceso, Restantes } from '../api/acceso.ts'
import type { MotivoSinCupo } from '../api/eventos.ts'
import { EntradaEnVivo } from '../components/organisms/EntradaEnVivo.tsx'
import type { Personaje } from '../contenido/personajes.ts'
import { DemoEnVivo } from './DemoEnVivo.tsx'

interface Props {
  apiUrl: string
  personaje: Personaje
  acceso: Acceso | null
  onAcceso: (acceso: Acceso) => void
  onSinCupo: (motivo: MotivoSinCupo) => void
}

/** Chat en vivo: primero la entrada con código y después una conversación por persona. */
export default function EnVivo({ apiUrl, personaje, acceso, onAcceso, onSinCupo }: Props) {
  const codigo = acceso?.codigo ?? null
  const porConversacion = acceso?.restantes?.conversacion ?? 0
  const guardarRestantes = useCallback(
    // Otra persona es otra conversación: solo se conserva lo del código.
    (restantes: Restantes) =>
      onAcceso({ codigo, restantes: { ...restantes, conversacion: porConversacion } }),
    [codigo, porConversacion, onAcceso],
  )
  if (acceso === null) return <EntradaEnVivo apiUrl={apiUrl} onEntrar={onAcceso} />
  return (
    <DemoEnVivo
      key={personaje.personaId}
      apiUrl={apiUrl}
      personaje={personaje}
      acceso={acceso}
      onRestantes={guardarRestantes}
      onSinCupo={onSinCupo}
    />
  )
}
