import { useEffect, useRef, useState } from 'react'

import type { Escritura } from '../../api/escritor.ts'
import { prefiereMenosMovimiento } from '../../api/preferencias.ts'
import { quienEspera, quienResponde, type EventoDe, type Turno } from '../../api/turnos.ts'
import { nombreAgente, textoSinCupo } from '../../contenido/textos.ts'
import { MensajeChat } from '../molecules/MensajeChat.tsx'
import { UsadoEnRespuesta } from '../molecules/UsadoEnRespuesta.tsx'
import { VerDetras } from '../molecules/VerDetras.tsx'
import estilos from './RespuestaChat.module.css'

/** Cómo se llega al detrás de una respuesta desde su mensaje. */
export interface AccesoDetras {
  /** Es el que está a la vista. */
  abierto: boolean
  /** Se abre en una hoja; si no, se ve a un lado. */
  enHoja: boolean
  onAbrir: () => void
}

interface Props {
  turno: Turno
  evento: EventoDe<'respuesta' | 'sin_cupo'>
  /** Reemplaza a los puntos de la espera. Solo cuenta al montarse: lo que ya estaba no crece. */
  llega: boolean
  /** Se llevó al final de una vez: si crecía, queda abierta. */
  saltada: boolean
  /** Mientras se escribe. */
  escritura?: Escritura
  /** Falta si el turno no terminó: no hay un detrás que ver. */
  detras?: AccesoDetras
  onAbrirFuente?: () => void
}

/** Una respuesta. La que llega crece desde el globo de los puntos, con quien esperaba en su lugar. */
export function RespuestaChat({
  turno,
  evento,
  llega,
  saltada,
  escritura,
  detras,
  onAbrirFuente,
}: Props) {
  const boton = useRef<HTMLButtonElement>(null)
  const [creciendo, setCreciendo] = useState(llega)
  // Empieza con quien esperaba: si firma otro, como un mensaje automático, se funden.
  const [esperaba, setEsperaba] = useState(() => llega && !prefiereMenosMovimiento())
  useEffect(() => {
    if (!esperaba) return
    const espera = setTimeout(() => setEsperaba(false))
    return () => clearTimeout(espera)
  }, [esperaba])
  const quien = esperaba ? quienEspera(turno) : quienResponde(turno)

  const { texto, fuentes = [] } =
    evento.evento === 'respuesta' ? evento.datos : { texto: textoSinCupo(evento.datos.motivo) }
  const escribiendo = escritura !== undefined
  const crece = creciendo && !saltada
  const clases = [estilos.respuesta]
  if (crece) clases.push(estilos.crece)
  if (saltada) clases.push(estilos.saltada)
  return (
    <div
      className={clases.join(' ')}
      onAnimationEnd={({ target, currentTarget }) => {
        if (target === currentTarget) setCreciendo(false)
      }}
    >
      <div className={estilos.contenido}>
        <MensajeChat
          quien={quien}
          autor={nombreAgente(quien)}
          texto={texto}
          escritura={escritura}
          crece={crece}
          saltada={saltada}
          activo={detras?.abierto && !escribiendo}
          // Con su botón: ahí vuelve el foco al cerrar la hoja.
          onTocar={
            escribiendo || !detras || detras.abierto ? undefined : () => boton.current?.click()
          }
          pie={
            <UsadoEnRespuesta
              fuentes={fuentes}
              herramientas={turno.eventos.flatMap((e) =>
                e.evento === 'herramienta' ? [e.datos] : [],
              )}
              agente={turno.agente}
              oculta={escribiendo}
              onAbrirFuente={onAbrirFuente}
            />
          }
        />
        {detras && (
          <div className={escribiendo ? `${estilos.detras} ${estilos.oculto}` : estilos.detras}>
            <VerDetras ref={boton} numero={turno.numero} {...detras} />
          </div>
        )}
      </div>
    </div>
  )
}
