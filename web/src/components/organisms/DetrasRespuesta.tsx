import { useId, useMemo, useState } from 'react'

import type { DecisionAcuerdo } from '../../api/acuerdo.ts'
import type { Movimiento } from '../../api/animacion.ts'
import type { Contexto } from '../../api/grabacion.ts'
import { creditosConsultados, hallazgosDe } from '../../api/hallazgos.ts'
import type { Historial } from '../../api/historial.ts'
import { quienResponde, terminado, type Turno } from '../../api/turnos.ts'
import { contarPasos } from '../../api/useDetras.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { Avatar } from '../atoms/Avatar.tsx'
import { Icono } from '../atoms/Icono.tsx'
import { LoQueDiceLaBase } from '../molecules/LoQueDiceLaBase.tsx'
import { Pliegue } from '../molecules/Pliegue.tsx'
import { CreditosPersona } from './CreditosPersona.tsx'
import { RecorridoPregunta } from './RecorridoPregunta.tsx'
import estilos from './DetrasRespuesta.module.css'

export interface Diagrama {
  abierto: boolean
  /** Lo que ya había al abrirlo o cerrarlo no vuelve a animarse. */
  desde: number
}

interface Props {
  turno: Turno
  historial: Historial
  /** Nombre corto, como firma en el chat. */
  usuario: string
  /** Nombre completo, como está en la base. */
  nombre: string
  /** `null` si no llegó: quedan los resúmenes de las herramientas. */
  ficha: Contexto | null
  /** Lo que decidió el asesor sobre los acuerdos que se pidieron en este turno. */
  decisiones?: readonly DecisionAcuerdo[]
  /** Pueden llegar más eventos de este turno. */
  abierto: boolean
  movimiento: Movimiento
  /** Cómo quedaron los datos y el diagrama la última vez: cada pregunta monta un panel nuevo. */
  datosAbiertos?: boolean
  onDatos?: (abiertos: boolean) => void
  diagramaInicial?: Diagrama
  onDiagrama?: (diagrama: Diagrama) => void
}

const textos = TEXTOS.detras

/** De dónde salió una respuesta: lo consultado, el camino de la pregunta y los créditos. */
export function DetrasRespuesta({
  turno,
  historial,
  usuario,
  nombre,
  ficha,
  decisiones,
  abierto,
  movimiento,
  datosAbiertos,
  onDatos,
  diagramaInicial,
  onDiagrama,
}: Props) {
  const id = useId()
  const [diagrama, setDiagrama] = useState(diagramaInicial ?? { abierto: true, desde: 0 })
  const { eventos } = turno
  const hallazgos = hallazgosDe(eventos, ficha, decisiones)
  const consultados = useMemo(() => creditosConsultados(eventos), [eventos])
  const listo = terminado(turno)

  return (
    <section className={estilos.detras} aria-labelledby={`${id}titulo`}>
      <div className={estilos.encabezado}>
        <Avatar quien={quienResponde(turno)} />
        <div className={estilos.textos}>
          <h3 id={`${id}titulo`} className={estilos.titulo}>
            {textos.titulo}
          </h3>
          <p className={estilos.pregunta}>{turno.mensaje}</p>
        </div>
      </div>

      <section
        className={listo ? estilos.base : `${estilos.base} ${estilos.reserva}`}
        aria-labelledby={`${id}base`}
      >
        <h4 id={`${id}base`} className={estilos.subtitulo}>
          {textos.base}
        </h4>{' '}
        {listo && hallazgos.length > 0 ? (
          <LoQueDiceLaBase hallazgos={hallazgos} />
        ) : (
          <p className={estilos.nota}>{listo ? textos.sinHerramientas : textos.basePendiente}</p>
        )}
      </section>

      <div className={estilos.diagrama}>
        <h4 className={estilos.subtitulo}>
          <button
            type="button"
            className={estilos.abrir}
            aria-expanded={diagrama.abierto}
            aria-controls={diagrama.abierto ? `${id}diagrama` : undefined}
            onClick={() => {
              const nuevo = { abierto: !diagrama.abierto, desde: contarPasos(turno) }
              setDiagrama(nuevo)
              onDiagrama?.(nuevo)
            }}
          >
            {textos.diagrama}
            <Icono nombre="abrir" />
          </button>
        </h4>
        <Pliegue id={`${id}diagrama`} abierto={diagrama.abierto}>
          <RecorridoPregunta
            key={turno.numero}
            turno={turno}
            historial={historial}
            usuario={usuario}
            abierto={abierto}
            movimiento={{ ...movimiento, desde: Math.max(movimiento.desde, diagrama.desde) }}
          />
        </Pliegue>
      </div>

      {ficha && (
        <CreditosPersona
          nombre={nombre}
          ficha={ficha}
          consultados={consultados}
          nivel={4}
          abiertos={datosAbiertos}
          onAlternar={onDatos}
        />
      )}
    </section>
  )
}
