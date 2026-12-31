import { useCallback, useEffect, useMemo, useState } from 'react'

import { urlArchivo } from '../api/carga.ts'
import { creditoDelCertificado } from '../api/certificado.ts'
import type { Herramienta } from '../api/eventos.ts'
import type { Fase } from '../api/fuente.ts'
import type { Grabacion, ResumenGrabacion } from '../api/grabacion.ts'
import { prefiereMenosMovimiento } from '../api/preferencias.ts'
import { agruparPorTurno, type Turno } from '../api/turnos.ts'
import { useReproductor } from '../api/useReproductor.ts'
import { ErrorDescarga } from '../api/validacion.ts'
import { Boton } from '../components/atoms/Boton.tsx'
import { Desplegable } from '../components/atoms/Desplegable.tsx'
import { Esperando } from '../components/atoms/Esperando.tsx'
import { Aviso } from '../components/molecules/Aviso.tsx'
import { ControlesReproduccion } from '../components/molecules/ControlesReproduccion.tsx'
import { DatosGrabacion } from '../components/molecules/DatosGrabacion.tsx'
import { Conversacion } from '../components/organisms/Conversacion.tsx'
import { HojaMensaje } from '../components/templates/HojaMensaje.tsx'
import type { Personaje } from '../contenido/personajes.ts'
import { formatearFechaSinHora, TEXTOS } from '../contenido/textos.ts'

/** Las grabaciones anteriores al orquestador no traen su decisión en ninguna pregunta. */
const tieneOrquestador = ({ turnos }: Grabacion) =>
  turnos.some(({ eventos }) => eventos.some(({ evento }) => evento === 'enrutamiento'))

const SIN_PASOS: never[] = []

const ANUNCIOS: Partial<Record<Fase, string>> = {
  en_curso: TEXTOS.anuncios.enCurso,
  pausado: TEXTOS.anuncios.pausado,
  terminado: TEXTOS.anuncios.terminado,
}

function notaCertificado(herramienta: Herramienta) {
  return creditoDelCertificado(herramienta) === null ? null : <p>{TEXTOS.grabacion.certificado}</p>
}

interface Props {
  /** Al menos una; todas del mismo personaje. */
  grabaciones: readonly ResumenGrabacion[]
  personaje: Personaje
  /** Con la que empieza la primera grabación; por defecto, la primera. */
  pregunta?: number
}

export function DemoGrabada({ grabaciones, personaje, pregunta }: Props) {
  const [id, setId] = useState(grabaciones[0].id)
  const [intento, setIntento] = useState(0)
  return (
    <Reproduccion
      key={`${id} ${intento}`}
      id={id}
      grabaciones={grabaciones}
      personaje={personaje}
      pregunta={id === grabaciones[0].id ? pregunta : undefined}
      onElegir={setId}
      onReintentar={() => setIntento((n) => n + 1)}
    />
  )
}

interface PropsReproduccion extends Props {
  id: string
  onElegir: (id: string) => void
  onReintentar: () => void
}

function Reproduccion({
  id,
  grabaciones,
  personaje,
  pregunta,
  onElegir,
  onReintentar,
}: PropsReproduccion) {
  // Se lee una vez: cambiar la preferencia a mitad de camino no debe reiniciar la conversación.
  const [menosMovimiento] = useState(prefiereMenosMovimiento)
  const resultado = useReproductor(id, {
    autoInicio: !menosMovimiento,
    escribir: !menosMovimiento,
    preguntaInicial: pregunta,
  })
  const lista = resultado.carga === 'lista' ? resultado : null
  const pasos = lista?.estado.pasos ?? SIN_PASOS
  const grabada = lista?.grabacion
  const turnos = useMemo(
    () => agruparPorTurno(pasos, grabada !== undefined && tieneOrquestador(grabada)),
    [pasos, grabada],
  )

  // La decisión llega cuando ya se leyó la respuesta: la del último turno espera a que se escriba.
  const leyendo = lista !== null && lista.estado.escribiendo !== null
  const decisiones = useCallback(
    (turno: Turno) => {
      const decision = grabada?.turnos[turno.numero - 1]?.decision
      if (decision === undefined || !turno.chat.some(({ evento }) => evento === 'respuesta')) {
        return []
      }
      if (leyendo && turno.numero === turnos.length) return []
      return [{ acuerdoId: decision.acuerdo_id, estado: decision.estado }]
    },
    [grabada, leyendo, turnos.length],
  )

  const mostrarCompleta =
    menosMovimiento && lista?.estado.fase === 'inactivo' ? lista.controles.saltarAlFinal : null
  useEffect(() => mostrarCompleta?.(), [mostrarCompleta])

  const selector = grabaciones.length > 1 && (
    <div>
      <Desplegable
        etiqueta={TEXTOS.grabacion.elegir}
        valor={id}
        opciones={grabaciones.map((g) => ({ valor: g.id, texto: g.titulo }))}
        onCambio={onElegir}
      />
    </div>
  )

  if (resultado.carga === 'error') {
    const { error } = resultado
    const { errorRed, errorInvalida, reintentar } = TEXTOS.grabacion
    return (
      <HojaMensaje>
        {selector}
        <Aviso
          urgente
          titulo={error instanceof ErrorDescarga ? errorRed : errorInvalida}
          accion={<Boton onClick={onReintentar}>{reintentar}</Boton>}
        >
          {error.message}
        </Aviso>
      </HojaMensaje>
    )
  }
  if (lista === null) {
    return (
      <HojaMensaje>
        <Esperando texto={TEXTOS.grabacion.cargando} />
      </HojaMensaje>
    )
  }

  const { grabacion, estado, controles } = lista
  // Apareció completa sin reproducirse: se lee desde la pregunta pedida.
  const completa = estado.corrida === 0 && estado.fase === 'terminado'
  return (
    <Conversacion
      titulo={grabacion.titulo}
      etiqueta={TEXTOS.grabacion.etiqueta(formatearFechaSinHora(grabacion.fecha_grabacion))}
      usuario={personaje.nombreCorto}
      nombre={personaje.nombre}
      ficha={grabacion.contexto ?? null}
      turnos={turnos}
      enCurso={estado.fase === 'en_curso'}
      escribiendo={estado.escribiendo}
      corrida={estado.corrida}
      pausado={estado.fase === 'pausado'}
      velocidad={estado.velocidad}
      saltada={estado.saltada}
      abrirEn={completa ? (pregunta ?? 1) : undefined}
      anuncio={ANUNCIOS[estado.fase] ?? ''}
      datos={
        <>
          <DatosGrabacion
            fecha={grabacion.fecha_grabacion}
            modelo={grabacion.modelo}
            archivo={urlArchivo(`${grabacion.id}.json`)}
          />
          {selector}
        </>
      }
      extra={notaCertificado}
      decisiones={decisiones}
      onElegirAnterior={controles.pausar}
      onAbrirDatos={controles.pausar}
      onAbrirFuente={controles.pausar}
      pie={
        <ControlesReproduccion
          fase={estado.fase}
          velocidad={estado.velocidad}
          pasosVistos={estado.pasos.length}
          totalPasos={estado.totalPasos}
          onPausar={controles.pausar}
          onReanudar={controles.reanudar}
          onReiniciar={controles.reiniciar}
          onFinal={controles.saltarAlFinal}
          onVelocidad={controles.cambiarVelocidad}
        />
      }
    />
  )
}
