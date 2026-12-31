import { useState, type ReactNode } from 'react'

import type { DecisionAcuerdo } from '../../api/acuerdo.ts'
import type { Escribiendo } from '../../api/escritor.ts'
import type { Herramienta } from '../../api/eventos.ts'
import { SALIDA_MS } from '../../api/ritmo.ts'
import { idPregunta, quienEspera, terminado, type Turno } from '../../api/turnos.ts'
import { useSalida } from '../../api/useSalida.ts'
import { nombreAgente, TEXTOS } from '../../contenido/textos.ts'
import { Apertura } from '../atoms/Apertura.tsx'
import { DecisionAsesor } from '../molecules/DecisionAsesor.tsx'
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
  /** Lo que un asesor ya decidió: va al final, después de la respuesta. */
  decisiones?: readonly DecisionAcuerdo[]
  onAbrirFuente?: () => void
}

const textos = TEXTOS.conversacion

/** Una pregunta con su respuesta, en el orden en que ocurrió. */
export function TurnoConversacion({
  turno,
  usuario,
  enCurso,
  escribiendo = null,
  saltada = false,
  detras,
  extra,
  decisiones = [],
  onAbrirFuente,
}: Props) {
  // Lo que llegue a un turno que se montó completo ya estaba: solo se mueve lo de uno que empieza.
  const [nuevo] = useState(() => !terminado(turno))
  const anima = nuevo && !saltada
  const preguntando = escribiendo?.tipo === 'pregunta'
  const respondido = turno.chat.some(({ evento }) => evento !== 'pendiente_aprobacion')
  const esperando = enCurso && !respondido
  // Si se detiene o falla, los puntos se cierran a la vez que se abre el aviso.
  const conEspera = useSalida(esperando, SALIDA_MS.agente) && !respondido
  const ultimaRespuesta = turno.chat.findLast(({ evento }) => evento === 'respuesta')
  return (
    <li id={idPregunta(turno.numero)} className={estilos.turno}>
      <div className={nuevo ? `${estilos.pregunta} ${estilos.nueva}` : estilos.pregunta}>
        <MensajeChat propio quien="cliente" autor={usuario} texto={turno.mensaje} />
      </div>
      <div className={estilos.respuesta}>
        {turno.conOrquestador && turno.cambiaAgente && turno.agente !== null && (
          <Apertura anima={anima}>
            <p className={estilos.cambio}>{textos.cambio(nombreAgente(turno.agente))}</p>
          </Apertura>
        )}
        {turno.chat.map((evento, i) =>
          evento.evento === 'pendiente_aprobacion' ? (
            <Apertura key={i} anima={anima}>
              <p className={estilos.junto}>
                {textos.pendiente(evento.datos.tipo.replaceAll('_', ' '), evento.datos.id)}
              </p>
            </Apertura>
          ) : (
            <RespuestaChat
              key={i}
              turno={turno}
              evento={evento}
              llega={anima}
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
        {conEspera && (
          <div
            className={esperando ? estilos.espera : `${estilos.espera} ${estilos.cierra}`}
            inert={!esperando}
          >
            <EsperaRespuesta quien={quienEspera(turno)} />
          </div>
        )}
        {turno.eventos.map((evento, i) => {
          const oferta = evento.evento === 'herramienta' && extra?.(evento.datos)
          return (
            oferta && (
              <Apertura key={i} anima={anima}>
                <div className={estilos.junto}>{oferta}</div>
              </Apertura>
            )
          )
        })}
        {decisiones.map(({ acuerdoId, estado }) => (
          <Apertura key={acuerdoId} anima={anima}>
            <div className={estilos.junto}>
              <DecisionAsesor acuerdoId={acuerdoId} decision={estado} />
            </div>
          </Apertura>
        ))}
      </div>
    </li>
  )
}
