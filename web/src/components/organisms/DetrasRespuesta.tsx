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
import { CreditosPersona } from './CreditosPersona.tsx'
import { RecorridoPregunta } from './RecorridoPregunta.tsx'
import estilos from './DetrasRespuesta.module.css'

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
  /** Al lado del chat; si no, debajo de su mensaje, con el diagrama cerrado. */
  ancha: boolean
  /** Pueden llegar más eventos de este turno. */
  abierto: boolean
  movimiento: Movimiento
  onAbrirDatos?: () => void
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
  ancha,
  abierto,
  movimiento,
  onAbrirDatos,
}: Props) {
  const id = useId()
  /** `desde`: lo que ya había al abrirlo o cerrarlo no vuelve a animarse. */
  const [diagrama, setDiagrama] = useState({ abierto: ancha, desde: 0 })
  const { eventos } = turno
  const hallazgos = hallazgosDe(eventos, ficha, decisiones)
  const consultados = useMemo(() => creditosConsultados(eventos), [eventos])
  const listo = terminado(turno)

  return (
    <section
      className={ancha ? estilos.detras : `${estilos.detras} ${estilos.debajo}`}
      aria-labelledby={`${id}titulo`}
    >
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
            onClick={() => setDiagrama({ abierto: !diagrama.abierto, desde: contarPasos(turno) })}
          >
            {textos.diagrama}
            <Icono nombre="abrir" />
          </button>
        </h4>
        {diagrama.abierto && (
          <div id={`${id}diagrama`}>
            <RecorridoPregunta
              key={turno.numero}
              turno={turno}
              historial={historial}
              usuario={usuario}
              abierto={abierto}
              movimiento={{ ...movimiento, desde: Math.max(movimiento.desde, diagrama.desde) }}
            />
          </div>
        )}
      </div>

      {ficha && (
        <CreditosPersona
          nombre={nombre}
          ficha={ficha}
          consultados={consultados}
          nivel={4}
          onAbrir={onAbrirDatos}
        />
      )}
    </section>
  )
}
