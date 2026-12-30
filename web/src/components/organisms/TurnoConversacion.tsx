import type { ReactNode } from 'react'

import type { Escribiendo, Escritura } from '../../api/escritor.ts'
import type { Herramienta } from '../../api/eventos.ts'
import { idPregunta, quienResponde, type EventoChat, type Turno } from '../../api/turnos.ts'
import { nombreAgente, TEXTOS, textoSinCupo } from '../../contenido/textos.ts'
import { Esperando } from '../atoms/Esperando.tsx'
import { MensajeChat } from '../molecules/MensajeChat.tsx'
import { UsadoEnRespuesta } from '../molecules/UsadoEnRespuesta.tsx'
import estilos from './TurnoConversacion.module.css'

interface Props {
  turno: Turno
  usuario: string
  /** Pueden llegar más eventos de este turno. */
  enCurso: boolean
  /** Lo que se está escribiendo en este turno. */
  escribiendo?: Escribiendo | null
  /** Va entre la pregunta y la respuesta; en pantallas anchas está en su propia columna. */
  recorrido?: ReactNode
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
  return (
    <MensajeChat
      quien={quien}
      autor={nombreAgente(quien)}
      texto={texto}
      escritura={escritura}
      pie={
        <UsadoEnRespuesta
          fuentes={fuentes}
          herramientas={turno.eventos.flatMap((e) => (e.evento === 'herramienta' ? [e.datos] : []))}
          agente={turno.agente}
          oculta={escritura !== undefined}
          onAbrirFuente={onAbrirFuente}
        />
      }
    />
  )
}

/** Una pregunta con su respuesta, en el orden en que ocurrió. */
export function TurnoConversacion({
  turno,
  usuario,
  enCurso,
  escribiendo = null,
  recorrido,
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
      {recorrido}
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
