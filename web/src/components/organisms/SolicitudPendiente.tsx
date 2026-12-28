import { useEffect, useRef, useState } from 'react'

import type { EstadoAcuerdo } from '../../api/acuerdo.ts'
import { useAcuerdo } from '../../api/useAcuerdo.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { AvisoSolicitud } from '../molecules/AvisoSolicitud.tsx'
import { TarjetaAsesor } from './TarjetaAsesor.tsx'

interface Props {
  apiUrl: string
  sessionId: string
  acuerdoId: number
  nombre: string
  agenteOcupado: boolean
  onDecidido: (id: number, estado: EstadoAcuerdo) => void
  onPreguntar: () => void
  /** Ya se decidió y se cerró: no vuelve a aparecer. */
  onCerrar: (id: number) => void
}

/** Primero el aviso; al tocarlo, la tarjeta para decidir. "Decidir después" vuelve al aviso. */
export function SolicitudPendiente({
  apiUrl,
  sessionId,
  acuerdoId,
  nombre,
  agenteOcupado,
  onDecidido,
  onPreguntar,
  onCerrar,
}: Props) {
  const { acuerdo, error, ocupado, cargar, decidir } = useAcuerdo(apiUrl, acuerdoId, sessionId)
  const [abierta, setAbierta] = useState(false)
  const aviso = useRef<HTMLButtonElement>(null)
  const volverAlAviso = useRef(false)

  const estado = acuerdo?.estado ?? 'pendiente'
  useEffect(() => {
    if (estado !== 'pendiente') onDecidido(acuerdoId, estado)
  }, [estado, acuerdoId, onDecidido])
  useEffect(() => {
    if (!abierta && volverAlAviso.current) aviso.current?.focus({ preventScroll: true })
  }, [abierta])

  if (!abierta) {
    return (
      <AvisoSolicitud
        ref={aviso}
        texto={TEXTOS.asesor.aviso}
        onAbrir={() => setAbierta(true)}
      />
    )
  }
  return (
    <TarjetaAsesor
      nombre={nombre}
      acuerdo={acuerdo}
      error={error}
      ocupado={ocupado}
      agenteOcupado={agenteOcupado}
      onDecidir={decidir}
      onReintentar={cargar}
      onDespues={() => {
        volverAlAviso.current = true
        setAbierta(false)
      }}
      onPreguntar={() => {
        onCerrar(acuerdoId)
        onPreguntar()
      }}
      onCerrar={() => onCerrar(acuerdoId)}
    />
  )
}
