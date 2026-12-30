import type { Historial } from '../../api/historial.ts'
import { nombreAgente, TEXTOS } from '../../contenido/textos.ts'
import { Avatar } from '../atoms/Avatar.tsx'
import { MedidorContexto } from '../atoms/MedidorContexto.tsx'
import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './CajaContexto.module.css'

interface Props {
  historial: Historial
  /** Lo que recibió esta pregunta o lo que recibirá la siguiente. */
  cual: 'antes' | 'siguiente'
  /** Pueden llegar más eventos de esta pregunta. */
  abierto: boolean
}

const textos = TEXTOS.recorrido

/** Contenido de una caja del diagrama, que es un botón: solo lleva `span`. */
export function CajaContexto({ historial: { antes, despues, sinGuardar }, cual, abierto }: Props) {
  if (cual === 'antes') {
    return (
      <span className={estilos.caja}>
        <MedidorContexto llenas={antes.length} />
        {antes.length === 0 && <span className={estilos.texto}>{textos.contextoVacio}</span>}
        {antes.map(({ numero, mensaje, agente }) => {
          // Si nadie atendió el tema, respondió el orquestador, como en el chat.
          const quien = agente ?? 'orquestador'
          return (
            <span key={numero} className={estilos.pregunta}>
              <Avatar quien={quien} tamano="s" />
              <SoloLector>{nombreAgente(quien)}: </SoloLector>
              <span className={estilos.mensaje}>{mensaje}</span>{' '}
            </span>
          )
        })}
      </span>
    )
  }
  if (despues === null && abierto) {
    return (
      <span className={`${estilos.caja} ${estilos.siguiente}`}>
        <span className={estilos.texto}>{textos.contextoPendiente}</span>
      </span>
    )
  }
  const suma = despues !== null && sinGuardar === null
  const texto = sinGuardar
    ? textos.sinGuardar[sinGuardar]
    : despues === null
      ? textos.cortada
      : despues.length === antes.length
        ? textos.seSumaYSale
        : textos.seSuma
  return (
    <span className={`${estilos.caja} ${estilos.siguiente}`}>
      <MedidorContexto llenas={(despues ?? antes).length} nueva={suma} />
      <span className={estilos.texto}>{texto}</span>
    </span>
  )
}
