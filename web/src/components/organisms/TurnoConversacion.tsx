import { useState, type ReactNode } from 'react'

import type { Escribiendo } from '../../api/escritor.ts'
import type { Herramienta } from '../../api/eventos.ts'
import { idPregunta, quienEspera, type Turno } from '../../api/turnos.ts'
import { nombreAgente, TEXTOS } from '../../contenido/textos.ts'
import { EsperaRespuesta } from '../molecules/EsperaRespuesta.tsx'
import { MensajeChat } from '../molecules/MensajeChat.tsx'
import { RespuestaChat, type AccesoDetras } from './RespuestaChat.tsx'
import estilos from './TurnoConversacion.module.css'

interface Props {
  turno: Turno
  usuario: string
  /** Pueden llegar más eventos de este turno. */
  enCurso: boolean
  /** Lo que se está escribiendo en este turno. */
  escribiendo?: Escribiendo | null
  /** Se llevó al final de una vez: nada termina de abrirse. */
  saltada?: boolean
  /** Falta si el turno no terminó: no hay un detrás que ver. */
  detras?: AccesoDetras
  extra?: (herramienta: Herramienta) => ReactNode
  /** Va al final, después de la respuesta. */
  cierre?: ReactNode
  onAbrirFuente?: () => void
}

const textos = TEXTOS.conversacion

/** `llega`: solo cuenta al montarse; un cambio que ya estaba no se vuelve a abrir. */
function CambioDeAgente({
  agente,
  llega,
  saltada,
}: {
  agente: string
  llega: boolean
  saltada: boolean
}) {
  const [abre] = useState(llega)
  return (
    <div className={abre && !saltada ? `${estilos.cambio} ${estilos.abre}` : estilos.cambio}>
      <div className={estilos.recorte}>
        <p className={estilos.aviso}>{textos.cambio(nombreAgente(agente))}</p>
      </div>
    </div>
  )
}

/** Una pregunta con su respuesta, en el orden en que ocurrió. */
export function TurnoConversacion({
  turno,
  usuario,
  enCurso,
  escribiendo = null,
  saltada = false,
  detras,
  extra,
  cierre,
  onAbrirFuente,
}: Props) {
  const llega = enCurso || escribiendo !== null
  const [preguntaNueva] = useState(llega)
  const preguntando = escribiendo?.tipo === 'pregunta'
  const respondido = turno.chat.some(({ evento }) => evento !== 'pendiente_aprobacion')
  const ultimaRespuesta = turno.chat.findLast(({ evento }) => evento === 'respuesta')
  return (
    <li id={idPregunta(turno.numero)} className={estilos.turno}>
      <div className={preguntaNueva ? `${estilos.pregunta} ${estilos.nueva}` : estilos.pregunta}>
        <MensajeChat propio quien="cliente" autor={usuario} texto={turno.mensaje} />
      </div>
      <div className={estilos.respuesta}>
        {turno.conOrquestador && turno.cambiaAgente && turno.agente !== null && (
          <CambioDeAgente agente={turno.agente} llega={llega} saltada={saltada} />
        )}
        {turno.chat.map((evento, i) =>
          evento.evento === 'pendiente_aprobacion' ? (
            <p key={i} className={estilos.junto}>
              {textos.pendiente(evento.datos.tipo.replaceAll('_', ' '), evento.datos.id)}
            </p>
          ) : (
            <RespuestaChat
              key={i}
              turno={turno}
              evento={evento}
              llega={llega}
              saltada={saltada}
              escritura={
                evento === ultimaRespuesta && escribiendo?.tipo === 'respuesta'
                  ? escribiendo.escritura
                  : undefined
              }
              detras={detras}
              onAbrirFuente={onAbrirFuente}
            />
          ),
        )}
        {/* En el lugar de la respuesta, que lo reemplaza: por eso va antes de lo demás. */}
        {preguntando && <div className={estilos.reserva} />}
        {enCurso && !respondido && (
          <div className={estilos.espera}>
            <EsperaRespuesta quien={quienEspera(turno)} />
          </div>
        )}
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
      </div>
    </li>
  )
}
