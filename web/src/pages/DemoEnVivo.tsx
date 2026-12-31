import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { Acceso, Restantes } from '../api/acceso.ts'
import { acuerdosPedidos, type EstadoAcuerdo } from '../api/acuerdo.ts'
import { creditoDelCertificado, descargarCertificado } from '../api/certificado.ts'
import { ErrorEnVivo } from '../api/clienteEnVivo.ts'
import { traerMientrasSeAbre } from '../api/desplazar.ts'
import type { MotivoSinCupo } from '../api/eventos.ts'
import { useFicha } from '../api/useFicha.ts'
import type { Fase } from '../api/fuente.ts'
import { prefiereMenosMovimiento } from '../api/preferencias.ts'
import { SALIDA_MS } from '../api/ritmo.ts'
import { agruparPorTurno, type Turno } from '../api/turnos.ts'
import { useConversacionEnVivo } from '../api/useConversacionEnVivo.ts'
import { Apertura } from '../components/atoms/Apertura.tsx'
import { Boton } from '../components/atoms/Boton.tsx'
import { EtiquetaAdaptable } from '../components/atoms/EtiquetaAdaptable.tsx'
import { Icono } from '../components/atoms/Icono.tsx'
import { SoloLector } from '../components/atoms/SoloLector.tsx'
import { Aviso } from '../components/molecules/Aviso.tsx'
import { FormularioMensaje } from '../components/molecules/FormularioMensaje.tsx'
import { Conversacion } from '../components/organisms/Conversacion.tsx'
import { SolicitudPendiente } from '../components/organisms/SolicitudPendiente.tsx'
import type { Personaje } from '../contenido/personajes.ts'
import { TEXTOS } from '../contenido/textos.ts'

interface Props {
  apiUrl: string
  personaje: Personaje
  acceso: Acceso
  /** Para que otra persona empiece con lo que de verdad queda. */
  onRestantes: (restantes: Restantes) => void
  onSinCupo: (motivo: MotivoSinCupo) => void
}

const textos = TEXTOS.enVivo

function anuncio(fase: Fase, turno: Turno | undefined): string {
  if (fase === 'en_curso') return TEXTOS.anuncios.esperando
  const respuesta = turno?.chat.findLast((e) => e.evento === 'respuesta')
  return fase === 'terminado' && respuesta ? TEXTOS.anuncios.respondio(respuesta.datos.texto) : ''
}

/** Chat con la API. La página lo monta de nuevo por cada personaje. */
export function DemoEnVivo({ apiUrl, personaje, acceso, onRestantes, onSinCupo }: Props) {
  const { estado, cliente } = useConversacionEnVivo(apiUrl, personaje.personaId, acceso)
  const turnos = useMemo(() => agruparPorTurno(estado.pasos, true), [estado.pasos])
  const ultimo = turnos.at(-1)
  const { fase, error, sessionId, restantes } = estado
  const ficha = useFicha(apiUrl, personaje.personaId, acceso.codigo)

  const [decididos, setDecididos] = useState<Readonly<Record<number, EstadoAcuerdo>>>({})
  const [cerrados, setCerrados] = useState<readonly number[]>([])
  const anotarDecision = useCallback(
    (id: number, decision: EstadoAcuerdo) =>
      setDecididos((antes) => ({ ...antes, [id]: decision })),
    [],
  )
  // La solicitud del turno en curso espera a que se lea la respuesta que la explica.
  const leyendo = fase === 'en_curso' || estado.escribiendo !== null
  const porDecidir = acuerdosPedidos(leyendo ? turnos.slice(0, -1) : turnos).find(
    (id) => !cerrados.includes(id),
  )

  const respuesta = anuncio(fase, ultimo)
  const solicitud = porDecidir === undefined ? '' : TEXTOS.asesor.anuncio

  const decisiones = useCallback(
    (turno: Turno) =>
      acuerdosPedidos([turno]).flatMap((acuerdoId) => {
        const estado = decididos[acuerdoId]
        return estado === 'aprobado' || estado === 'rechazado' ? [{ acuerdoId, estado }] : []
      }),
    [decididos],
  )

  const motivo = ultimo?.chat.find((e) => e.evento === 'sin_cupo')?.datos.motivo
  useEffect(() => {
    // Al tope de una conversación se sigue en vivo: basta con empezar otra.
    if (motivo !== undefined && motivo !== 'tope_conversacion') onSinCupo(motivo)
  }, [motivo, onSinCupo])
  useEffect(() => {
    if (restantes) onRestantes(restantes)
  }, [restantes, onRestantes])

  return (
    <>
      <Conversacion
        titulo={textos.titulo(personaje.nombreCorto)}
        etiqueta={textos.etiquetaChat}
        accion={
          turnos.length > 0 && (
            <Boton onClick={cliente.reiniciar}>
              <Icono nombre="reiniciar" />
              <EtiquetaAdaptable>{textos.nueva}</EtiquetaAdaptable>
            </Boton>
          )
        }
        usuario={personaje.nombreCorto}
        nombre={personaje.nombre}
        ficha={ficha}
        turnos={turnos}
        enCurso={fase === 'en_curso'}
        escribiendo={estado.escribiendo}
        corrida={sessionId}
        enviosPropios={turnos.length}
        anuncio={respuesta}
        anunciosEnHoja={[respuesta, solicitud]}
        datos={
          <Aviso titulo={textos.demoTitulo(personaje.nombreCorto)}>
            {textos.demo(personaje.nombreCorto)}
          </Aviso>
        }
        inicio={textos.inicio}
        aviso={
          motivo === 'tope_conversacion' ? (
            <Aviso urgente titulo={textos.topeTitulo}>
              {TEXTOS.sinCupo.motivos[motivo]}
            </Aviso>
          ) : error ? (
            <Aviso
              urgente
              titulo={
                error instanceof ErrorEnVivo && error.causa === 'api_apagada'
                  ? textos.apagadaTitulo
                  : textos.errorTitulo
              }
            >
              {error.message}
            </Aviso>
          ) : (
            fase === 'cancelado' && turnos.length > 0 && <p role="status">{textos.cancelado}</p>
          )
        }
        extra={(herramienta) => {
          const creditoId = creditoDelCertificado(herramienta)
          return creditoId === null ? null : (
            <DescargaCertificado apiUrl={apiUrl} creditoId={creditoId} sessionId={sessionId} />
          )
        }}
        decisiones={decisiones}
        solicitud={
          porDecidir !== undefined && (
            <SolicitudPendiente
              key={`${sessionId} ${porDecidir}`}
              apiUrl={apiUrl}
              sessionId={sessionId}
              acuerdoId={porDecidir}
              nombre={personaje.nombreCorto}
              agenteOcupado={fase === 'en_curso'}
              onDecidido={anotarDecision}
              onPreguntar={() => void cliente.enviar(TEXTOS.asesor.pregunta)}
              onCerrar={(id) => setCerrados((antes) => [...antes, id])}
            />
          )
        }
        pie={
          <>
            {restantes && <p>{textos.restantes(restantes)}</p>}
            <FormularioMensaje
              esperando={fase === 'en_curso'}
              onEnviar={(mensaje) => void cliente.enviar(mensaje)}
              onDetener={cliente.cancelar}
            />
          </>
        }
      />
      <SoloLector anuncia>{solicitud}</SoloLector>
    </>
  )
}

interface PropsDescarga {
  apiUrl: string
  creditoId: number
  sessionId: string
}

function DescargaCertificado({ apiUrl, creditoId, sessionId }: PropsDescarga) {
  const [activa, setActiva] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const control = useRef<AbortController | null>(null)
  const alerta = useRef<HTMLParagraphElement>(null)
  useEffect(() => () => control.current?.abort(), [])
  // Se abre debajo del botón, que puede ser lo último que se ve del hilo.
  useEffect(() => {
    if (error === null) return
    return traerMientrasSeAbre(alerta.current!, prefiereMenosMovimiento() ? 0 : SALIDA_MS.agente)
  }, [error])

  const descargar = async () => {
    const { signal } = (control.current = new AbortController())
    setActiva(true)
    setError(null)
    try {
      await descargarCertificado(apiUrl, creditoId, sessionId, signal)
    } catch (causa) {
      if (!signal.aborted) setError(causa instanceof Error ? causa.message : String(causa))
    }
    if (!signal.aborted) setActiva(false)
  }

  return (
    <>
      <Boton onClick={() => void descargar()} inactivo={activa}>
        {activa ? textos.descargando : textos.descargar}
      </Boton>
      {error && (
        <Apertura anima>
          <p ref={alerta} role="alert">
            {error}
          </p>
        </Apertura>
      )}
    </>
  )
}
