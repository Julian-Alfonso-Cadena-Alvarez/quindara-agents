import type { ReactNode } from 'react'

import type { Escribiendo, Escritura } from '../../api/escritor.ts'
import type { Herramienta } from '../../api/eventos.ts'
import { idPregunta, type EventoChat, type Turno } from '../../api/turnos.ts'
import { nombreAgente, TEXTOS } from '../../contenido/textos.ts'
import { Esperando } from '../atoms/Esperando.tsx'
import { Aviso } from '../molecules/Aviso.tsx'
import { FuentesRespuesta } from '../molecules/FuentesRespuesta.tsx'
import { MensajeChat } from '../molecules/MensajeChat.tsx'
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
  switch (evento.evento) {
    case 'respuesta':
      return (
        <>
          <MensajeChat
            autor={turno.agente === null ? textos.automatico : nombreAgente(turno.agente)}
            cambia={turno.cambiaAgente}
            texto={evento.datos.texto}
            escritura={escritura}
          />
          <FuentesRespuesta
            fuentes={evento.datos.fuentes ?? []}
            oculta={escritura !== undefined}
            onAbrir={onAbrirFuente}
          />
        </>
      )
    case 'pendiente_aprobacion':
      return <p>{textos.pendiente(evento.datos.tipo.replaceAll('_', ' '), evento.datos.id)}</p>
    case 'sin_cupo':
      return (
        <Aviso titulo={TEXTOS.sinCupo.titulo}>{TEXTOS.sinCupo.motivos[evento.datos.motivo]}</Aviso>
      )
  }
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
          autor={usuario}
          texto={turno.mensaje}
          escritura={escrituraDe('pregunta')}
        />
      </div>
      {recorrido}
      <div className={estilos.respuesta}>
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
          return oferta && <div key={i}>{oferta}</div>
        })}
        {cierre}
        {enCurso && !respondido && <Esperando texto={textos.trabajando} />}
      </div>
    </li>
  )
}
