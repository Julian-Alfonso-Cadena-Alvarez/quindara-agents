import type { Grabacion } from '../../api/grabacion.ts'
import { enlaceDemo } from '../../api/rutas.ts'
import { agruparPorTurno, quienResponde } from '../../api/turnos.ts'
import { INICIO } from '../../contenido/inicio.ts'
import type { Personaje } from '../../contenido/personajes.ts'
import { formatearDia, nombreAgente, situacionDe, TEXTOS } from '../../contenido/textos.ts'
import { Cifra } from '../atoms/Cifra.tsx'
import { Esperando } from '../atoms/Esperando.tsx'
import { DatosFicha } from '../molecules/DatosFicha.tsx'
import { MensajeChat } from '../molecules/MensajeChat.tsx'
import { UsadoEnRespuesta } from '../molecules/UsadoEnRespuesta.tsx'
import estilos from './EjemploReal.module.css'

interface Props {
  personaje: Personaje
  /** `undefined`: todavía carga y reserva el espacio. `null`: no se pudo leer. */
  grabacion: Grabacion | null | undefined
  /** Desde 1. */
  pregunta: number
}

const textos = INICIO.ejemplo
const { ficha } = TEXTOS

/** Una pregunta con su respuesta y, al lado, lo que dice la base: tal como están en la grabación. */
export function EjemploReal({ personaje, grabacion, pregunta }: Props) {
  const turno = grabacion?.turnos.at(pregunta - 1)
  const fallo = grabacion !== undefined && !turno
  return (
    <div className={fallo ? estilos.ejemplo : `${estilos.ejemplo} ${estilos.reserva}`}>
      <div className={estilos.conversacion}>
        {grabacion === undefined && <Esperando texto={textos.cargando} />}
        {grabacion && turno && (
          <Intercambio personaje={personaje} grabacion={grabacion} turno={turno} />
        )}
        {fallo && <p>{textos.sinCargar}</p>}
        <p className={estilos.pie}>
          <a className={estilos.ver} href={enlaceDemo(personaje.personaId)}>
            {textos.ver}
          </a>
        </p>
      </div>
      {turno && <Base grabacion={grabacion} />}
    </div>
  )
}

interface PropsIntercambio {
  personaje: Personaje
  grabacion: Grabacion
  turno: Grabacion['turnos'][number]
}

function Intercambio({ personaje, grabacion, turno }: PropsIntercambio) {
  const [armado] = agruparPorTurno([
    { tipo: 'mensaje_usuario', turno: 0, texto: turno.mensaje_usuario },
    ...turno.eventos.map((evento) => ({ tipo: 'evento', turno: 0, evento }) as const),
  ])
  const { contexto } = grabacion
  const quien = quienResponde(armado)
  const respuesta = turno.eventos.find((e) => e.evento === 'respuesta')?.datos
  const herramientas = turno.eventos.flatMap((e) => (e.evento === 'herramienta' ? [e.datos] : []))
  return (
    <>
      <p className={estilos.nota}>
        {textos.conversacion(personaje.nombreCorto)}
        {contexto && `, ${situacionDe(contexto.dias_mora)}`}
      </p>
      <MensajeChat
        propio
        quien="cliente"
        autor={personaje.nombreCorto}
        texto={turno.mensaje_usuario}
      />
      {respuesta && (
        <MensajeChat
          quien={quien}
          autor={nombreAgente(quien)}
          texto={respuesta.texto}
          pie={
            <UsadoEnRespuesta
              fuentes={respuesta.fuentes ?? []}
              herramientas={herramientas}
              agente={quien}
              oculta={false}
            />
          }
        />
      )}
    </>
  )
}

/** El crédito vencido, con las dos cifras de la respuesta resaltadas igual que en ella. */
function Base({ grabacion }: { grabacion: Grabacion | null | undefined }) {
  const credito = grabacion?.contexto?.creditos.find((c) => c.vencida_desde !== null)
  if (!credito?.vencida_desde) return null
  return (
    <div className={estilos.base}>
      <h3 className={estilos.rotulo}>{textos.ficha}</h3>
      <p className={estilos.nota}>{ficha.credito(credito.producto, credito.credito_id)}</p>
      <DatosFicha
        datos={[
          [ficha.valorVencido, <Cifra key="valor">{credito.valor_vencido}</Cifra>],
          [ficha.desde, <Cifra key="desde">{formatearDia(credito.vencida_desde)}</Cifra>],
          [ficha.diasMora, String(credito.dias_mora)],
          [ficha.saldo, credito.saldo],
        ]}
      />
      <p className={`${estilos.nota} ${estilos.calcula}`}>{textos.nota}</p>
    </div>
  )
}
