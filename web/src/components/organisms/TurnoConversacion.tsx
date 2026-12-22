import type { ReactNode } from 'react'

import type { EventoChat, Turno } from '../../api/turnos.ts'
import { nombreAgente, TEXTOS } from '../../contenido/textos.ts'
import { Esperando } from '../atoms/Esperando.tsx'
import { Aviso } from '../molecules/Aviso.tsx'
import { MensajeChat } from '../molecules/MensajeChat.tsx'
import { PanelAgente, type Herramienta } from './PanelAgente.tsx'
import estilos from './TurnoConversacion.module.css'

interface Props {
  turno: Turno
  usuario: string
  /** Pueden llegar más eventos de este turno. */
  enCurso: boolean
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

/** Una pregunta con su respuesta y, al lado, su copia con lo que hizo el agente. */
export function TurnoConversacion({ turno, usuario, enCurso, extra }: Props) {
  const agente = turno.agente === null ? textos.agente : nombreAgente(turno.agente)
  const respondido = turno.chat.some(({ evento }) => evento !== 'pendiente_aprobacion')
  return (
    <li className={estilos.turno}>
      <div className={estilos.pregunta}>
        <MensajeChat propio autor={usuario} texto={turno.mensaje} />
      </div>
      <div className={estilos.panel}>
        <PanelAgente
          pregunta={turno.numero}
          eventos={turno.panel}
          respondido={respondido}
          extra={extra}
        />
      </div>
      <div className={estilos.respuesta}>
        {turno.chat.map((evento, i) => (
          <div key={i}>{contenidoChat(evento, agente)}</div>
        ))}
        {enCurso && !respondido && <Esperando texto={textos.trabajando} />}
      </div>
    </li>
  )
}
