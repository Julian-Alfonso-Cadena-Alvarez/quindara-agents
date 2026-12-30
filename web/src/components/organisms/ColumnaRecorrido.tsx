import { useEffect, useRef, useState } from 'react'

import type { Movimiento } from '../../api/animacion.ts'
import { historialDe } from '../../api/historial.ts'
import { terminado, type Turno } from '../../api/turnos.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { Desplegable } from '../atoms/Desplegable.tsx'
import { SoloLector } from '../atoms/SoloLector.tsx'
import { RecorridoPregunta } from './RecorridoPregunta.tsx'
import estilos from './ColumnaRecorrido.module.css'

interface Props {
  /** Cambia de identidad cada vez que llega un paso. */
  turnos: readonly Turno[]
  usuario: string
  /** Pueden llegar más eventos del último turno. */
  abierto: boolean
  movimiento: Movimiento
  /** La persona eligió ver una pregunta anterior: la grabación se pausa para que la lea. */
  onVerAnterior?: () => void
}

const textos = TEXTOS.recorrido

/** Un solo recorrido a la vista: el de la pregunta en curso o el que la persona elija. */
export function ColumnaRecorrido({ turnos, usuario, abierto, movimiento, onVerAnterior }: Props) {
  // La elección vale mientras no lleguen más pasos: al avanzar se vuelve a seguir la actual.
  const [eleccion, setEleccion] = useState<{ numero: number; turnos: readonly Turno[] }>()
  const ultimo = turnos.at(-1)
  const elegido =
    eleccion?.turnos === turnos ? turnos.find((t) => t.numero === eleccion.numero) : undefined
  const turno = elegido ?? ultimo
  const columna = useRef<HTMLDivElement>(null)

  // Si no cabe, la columna se desplaza por dentro: acompaña al paso que acaba de llegar.
  useEffect(() => {
    const actual = turnos.at(-1)
    if (!columna.current || !actual) return
    // Una pregunta nueva se ve desde el comienzo.
    if (actual.eventos.length === 0) columna.current.scrollTop = 0
    const llegados = columna.current.querySelectorAll(
      terminado(actual)
        ? '[data-paso="contexto-siguiente"]'
        : '[data-paso="agente"], ol [data-paso^="accion-"]',
    )
    const llegado = llegados[llegados.length - 1]
    if (!llegado) return
    const falta =
      llegado.getBoundingClientRect().bottom - columna.current.getBoundingClientRect().bottom
    if (falta > 0) columna.current.scrollTop += falta
  }, [turnos])

  if (turno === undefined) return <p className={estilos.vacio}>{textos.vacio}</p>
  return (
    <div ref={columna} className={estilos.fijo}>
      <RecorridoPregunta
        key={turno.numero}
        turno={turno}
        historial={historialDe(turnos, turno.numero)}
        usuario={usuario}
        abierto={abierto && turno === ultimo}
        // Volver a una pregunta no repite su animación.
        movimiento={elegido ? { ...movimiento, animar: false } : movimiento}
        selector={
          turnos.length > 1 && (
            <Desplegable
              etiqueta={<SoloLector>{textos.elegir}</SoloLector>}
              valor={turno.numero}
              opciones={turnos.map(({ numero }) => ({
                valor: numero,
                texto: textos.opcion(numero),
              }))}
              onCambio={(numero) => {
                setEleccion({ numero, turnos })
                if (numero !== ultimo?.numero) onVerAnterior?.()
              }}
            />
          )
        }
      />
    </div>
  )
}
