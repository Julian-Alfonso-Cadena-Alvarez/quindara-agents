import type { ReactNode } from 'react'

import type { Escribiendo, Escritura } from '../../api/escritor.ts'
import type { Herramienta } from '../../api/eventos.ts'
import {
  idDetras,
  idPregunta,
  quienResponde,
  type EventoChat,
  type Turno,
} from '../../api/turnos.ts'
import { nombreAgente, TEXTOS, textoSinCupo } from '../../contenido/textos.ts'
import { Esperando } from '../atoms/Esperando.tsx'
import { MensajeChat } from '../molecules/MensajeChat.tsx'
import { UsadoEnRespuesta } from '../molecules/UsadoEnRespuesta.tsx'
import { VerDetras } from '../molecules/VerDetras.tsx'
import estilos from './TurnoConversacion.module.css'

/** Cómo se llega al detrás de una respuesta desde su mensaje. */
export interface AccesoDetras {
  /** Es el que está a la vista. */
  abierto: boolean
  onAbrir: () => void
  /** Sin esto se ve a un lado y no se cierra. */
  onCerrar?: () => void
  /** El panel, si va debajo del mensaje. */
  panel?: ReactNode
}

interface Props {
  turno: Turno
  usuario: string
  /** Pueden llegar más eventos de este turno. */
  enCurso: boolean
  /** Lo que se está escribiendo en este turno. */
  escribiendo?: Escribiendo | null
  /** Falta si el turno no terminó: no hay un detrás que ver. */
  detras?: AccesoDetras
  extra?: (herramienta: Herramienta) => ReactNode
  /** Va al final, después de la respuesta. */
  cierre?: ReactNode
  onAbrirFuente?: () => void
}

const textos = TEXTOS.conversacion

function contenidoChat(
  evento: EventoChat,
  turno: Turno,
  escritura?: Escritura,
  detras?: AccesoDetras,
  onAbrirFuente?: () => void,
) {
  if (evento.evento === 'pendiente_aprobacion') {
    return (
      <p className={estilos.junto}>
        {textos.pendiente(evento.datos.tipo.replaceAll('_', ' '), evento.datos.id)}
      </p>
    )
  }
  const quien = quienResponde(turno)
  const { texto, fuentes = [] } =
    evento.evento === 'respuesta' ? evento.datos : { texto: textoSinCupo(evento.datos.motivo) }
  const escribiendo = escritura !== undefined
  return (
    <>
      <MensajeChat
        quien={quien}
        autor={nombreAgente(quien)}
        texto={texto}
        escritura={escritura}
        activo={detras?.abierto}
        onTocar={escribiendo || detras?.abierto ? undefined : detras?.onAbrir}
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
        <div className={escribiendo ? `${estilos.junto} ${estilos.oculto}` : estilos.junto}>
          <VerDetras numero={turno.numero} {...detras} />
        </div>
      )}
      {detras?.panel && (
        <div id={idDetras(turno.numero)} className={estilos.detras}>
          {detras.panel}
        </div>
      )}
    </>
  )
}

/** Una pregunta con su respuesta, en el orden en que ocurrió. */
export function TurnoConversacion({
  turno,
  usuario,
  enCurso,
  escribiendo = null,
  detras,
  extra,
  cierre,
  onAbrirFuente,
}: Props) {
  const respondido = turno.chat.some(({ evento }) => evento !== 'pendiente_aprobacion')
  const escrituraDe = (tipo: Escribiendo['tipo']) =>
    escribiendo?.tipo === tipo ? escribiendo.escritura : undefined
  const ultimaRespuesta = turno.chat.findLast(({ evento }) => evento === 'respuesta')
  return (
    <li id={idPregunta(turno.numero)} className={estilos.turno}>
      <div className={estilos.pregunta}>
        <MensajeChat
          propio
          quien="cliente"
          autor={usuario}
          texto={turno.mensaje}
          escritura={escrituraDe('pregunta')}
        />
      </div>
      <div className={estilos.respuesta}>
        {turno.conOrquestador && turno.cambiaAgente && turno.agente !== null && (
          <p className={estilos.cambio}>{textos.cambio(nombreAgente(turno.agente))}</p>
        )}
        {turno.chat.map((evento, i) => (
          <div key={i}>
            {contenidoChat(
              evento,
              turno,
              evento === ultimaRespuesta ? escrituraDe('respuesta') : undefined,
              detras,
              onAbrirFuente,
            )}
          </div>
        ))}
        {turno.eventos.map((evento, i) => {
          const oferta = evento.evento === 'herramienta' && extra?.(evento.datos)
          return (
            oferta && (
              <div key={i} className={estilos.junto}>
                {oferta}
              </div>
            )
          )
        })}
        <div className={estilos.junto}>{cierre}</div>
        {enCurso && !respondido && (
          <div className={estilos.junto}>
            <Esperando texto={textos.trabajando} />
          </div>
        )}
      </div>
    </li>
  )
}
