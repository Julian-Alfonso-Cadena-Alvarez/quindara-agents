import type { ReactNode } from 'react'

import type { Herramienta } from '../../api/eventos.ts'
import type { EventoChat, Turno } from '../../api/turnos.ts'
import { nombreAgente, TEXTOS } from '../../contenido/textos.ts'
import { Esperando } from '../atoms/Esperando.tsx'
import { Aviso } from '../molecules/Aviso.tsx'
import { MensajeChat } from '../molecules/MensajeChat.tsx'
import estilos from './TurnoConversacion.module.css'

interface Props {
  turno: Turno
  usuario: string
  /** Pueden llegar más eventos de este turno. */
  enCurso: boolean
  /** Va entre la pregunta y la respuesta; en pantallas anchas está en su propia columna. */
  recorrido?: ReactNode
  extra?: (herramienta: Herramienta) => ReactNode
}

const textos = TEXTOS.conversacion

function contenidoChat(evento: EventoChat, agente: string) {
  switch (evento.evento) {
    case 'respuesta':
      return <MensajeChat autor={agente} texto={evento.datos.texto} />
    case 'pendiente_aprobacion':
      return <p>{textos.pendiente(evento.datos.tipo.replaceAll('_', ' '), evento.datos.id)}</p>
    case 'sin_cupo':
      return (
        <Aviso titulo={TEXTOS.sinCupo.titulo}>{TEXTOS.sinCupo.motivos[evento.datos.motivo]}</Aviso>
      )
  }
}

/** Una pregunta con su respuesta, en el orden en que ocurrió. */
export function TurnoConversacion({ turno, usuario, enCurso, recorrido, extra }: Props) {
  const agente = turno.agente === null ? textos.agente : nombreAgente(turno.agente)
  const respondido = turno.chat.some(({ evento }) => evento !== 'pendiente_aprobacion')
  return (
    <li className={estilos.turno}>
      <div className={estilos.pregunta}>
        <MensajeChat propio autor={usuario} texto={turno.mensaje} />
      </div>
      {recorrido}
      <div className={estilos.respuesta}>
        {turno.chat.map((evento, i) => (
          <div key={i}>{contenidoChat(evento, agente)}</div>
        ))}
        {turno.eventos.map((evento, i) => {
          const oferta = evento.evento === 'herramienta' && extra?.(evento.datos)
          return oferta && <div key={i}>{oferta}</div>
        })}
        {enCurso && !respondido && <Esperando texto={textos.trabajando} />}
      </div>
    </li>
  )
}
