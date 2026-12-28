import { useEffect, useMemo, useRef, useState } from 'react'

import type { Acceso, Restantes } from '../api/acceso.ts'
import { creditoDelCertificado, descargarCertificado } from '../api/certificado.ts'
import { ErrorEnVivo } from '../api/clienteEnVivo.ts'
import type { MotivoSinCupo } from '../api/eventos.ts'
import { useFicha } from '../api/useFicha.ts'
import type { Fase } from '../api/fuente.ts'
import { agruparPorTurno, type Turno } from '../api/turnos.ts'
import { useConversacionEnVivo } from '../api/useConversacionEnVivo.ts'
import { Boton } from '../components/atoms/Boton.tsx'
import { Aviso } from '../components/molecules/Aviso.tsx'
import { FormularioMensaje } from '../components/molecules/FormularioMensaje.tsx'
import { Conversacion } from '../components/organisms/Conversacion.tsx'
import { FichaPersona } from '../components/organisms/FichaPersona.tsx'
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
      {ficha && <FichaPersona nombre={personaje.nombre} contexto={ficha} />}
      <Conversacion
        titulo={textos.titulo(personaje.nombreCorto)}
        usuario={personaje.nombreCorto}
        turnos={turnos}
        enCurso={fase === 'en_curso'}
        escribiendo={estado.escribiendo}
        corrida={sessionId}
        anuncio={anuncio(fase, ultimo)}
        datos={
          <>
            <Aviso titulo={textos.demoTitulo(personaje.nombreCorto)}>
              {textos.demo(personaje.nombreCorto)}
            </Aviso>
            {restantes && <p>{textos.restantes(restantes)}</p>}
            {turnos.length > 0 && (
              <div>
                <Boton onClick={cliente.reiniciar}>{textos.nueva}</Boton>
              </div>
            )}
          </>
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
        pie={
          <FormularioMensaje
            esperando={fase === 'en_curso'}
            onEnviar={(mensaje) => void cliente.enviar(mensaje)}
            onDetener={cliente.cancelar}
          />
        }
      />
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
  useEffect(() => () => control.current?.abort(), [])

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
      {error && <p role="alert">{error}</p>}
    </>
  )
}
