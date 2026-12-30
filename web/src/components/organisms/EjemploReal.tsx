import { enlaceDemo } from '../../api/rutas.ts'
import type { Grabacion } from '../../api/grabacion.ts'
import { agruparPorTurno, quienResponde } from '../../api/turnos.ts'
import { nombreHerramienta } from '../../contenido/herramientas.ts'
import { INICIO } from '../../contenido/inicio.ts'
import type { Personaje } from '../../contenido/personajes.ts'
import { formatearDia, nombreAgente } from '../../contenido/textos.ts'
import { DatosFicha } from '../molecules/DatosFicha.tsx'
import { MensajeChat } from '../molecules/MensajeChat.tsx'
import estilos from './EjemploReal.module.css'

interface Props {
  personaje: Personaje
  grabacion: Grabacion
  /** Desde 1. */
  pregunta: number
}

const textos = INICIO.ejemplo

/** Una pregunta, su consulta, su respuesta y la ficha, tal como están en la grabación. */
export function EjemploReal({ personaje, grabacion, pregunta }: Props) {
  const turno = grabacion.turnos.at(pregunta - 1)
  if (turno === undefined) return null
  const { contexto } = grabacion
  const [armado] = agruparPorTurno([
    { tipo: 'mensaje_usuario', turno: 0, texto: turno.mensaje_usuario },
    ...turno.eventos.map((evento) => ({ tipo: 'evento', turno: 0, evento }) as const),
  ])
  const quien = quienResponde(armado)
  const desde = contexto?.creditos.find((c) => c.vencida_desde !== null)?.vencida_desde
  return (
    <div className={estilos.ejemplo}>
      <p className={estilos.nota}>{textos.titulo(personaje.nombreCorto)}</p>
      <MensajeChat
        propio
        quien="cliente"
        autor={personaje.nombreCorto}
        texto={turno.mensaje_usuario}
      />
      {turno.eventos.map((evento, i) => {
        if (evento.evento === 'herramienta') {
          return (
            <p key={i} className={estilos.consulta}>
              {textos.consulto}: <strong>{nombreHerramienta(evento.datos.nombre)}</strong>
            </p>
          )
        }
        if (evento.evento === 'respuesta') {
          return (
            <MensajeChat
              key={i}
              quien={quien}
              autor={nombreAgente(quien)}
              texto={evento.datos.texto}
            />
          )
        }
        return null
      })}
      {contexto && (
        <div className={estilos.ficha}>
          <p className={estilos.rotulo}>{textos.ficha}</p>
          <DatosFicha
            datos={[
              [textos.vencido, contexto.valor_vencido_total],
              ...(desde ? ([[textos.desde, formatearDia(desde)]] as const) : []),
            ]}
          />
        </div>
      )}
      <p>
        <a href={enlaceDemo(personaje.personaId)}>{textos.ver}</a>
      </p>
    </div>
  )
}
