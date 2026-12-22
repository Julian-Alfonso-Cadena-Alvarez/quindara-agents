import { lazy, Suspense, useState } from 'react'

import type { MotivoSinCupo } from '../api/eventos.ts'
import type { ResumenGrabacion } from '../api/grabacion.ts'
import { useIndice, type EstadoIndice } from '../api/useIndice.ts'
import { Boton } from '../components/atoms/Boton.tsx'
import { Esperando } from '../components/atoms/Esperando.tsx'
import { Aviso } from '../components/molecules/Aviso.tsx'
import { EstadoVacio } from '../components/molecules/EstadoVacio.tsx'
import { Cabecera } from '../components/organisms/Cabecera.tsx'
import { GrupoOpciones } from '../components/organisms/GrupoOpciones.tsx'
import { HojaMensaje } from '../components/templates/HojaMensaje.tsx'
import { PlantillaDemo } from '../components/templates/PlantillaDemo.tsx'
import { PERSONAJES, type Personaje } from '../contenido/personajes.ts'
import { TEXTOS } from '../contenido/textos.ts'
import { DemoGrabada } from './DemoGrabada.tsx'

// Sin VITE_API_URL la condición es falsa al compilar y este código no llega al paquete.
const DemoEnVivo = import.meta.env.VITE_API_URL ? lazy(() => import('./DemoEnVivo.tsx')) : null

type Modo = 'grabada' | 'en_vivo'

/** Una grabación nombra a su personaje por el nombre o por la clave de `personajes.py`. */
function grabacionesDe(indice: EstadoIndice, { nombre, clave }: Personaje): ResumenGrabacion[] {
  if (indice.carga !== 'lista') return []
  return indice.grabaciones.filter(({ personaje }) => personaje === nombre || personaje === clave)
}

export function Demo() {
  const { indice, reintentar } = useIndice()
  const [personaje, setPersonaje] = useState(PERSONAJES[0])
  const [modo, setModo] = useState<Modo>('grabada')
  const [sinCupo, setSinCupo] = useState<MotivoSinCupo | null>(null)

  const opcionesPersonaje = PERSONAJES.map((p) => ({
    valor: p.personaId,
    titulo: p.nombre,
    detalle: p.descripcion,
    nota:
      modo === 'grabada' && indice.carga === 'lista' && grabacionesDe(indice, p).length === 0
        ? TEXTOS.personajes.sinGrabacion
        : undefined,
  }))

  return (
    <PlantillaDemo
      cabecera={<Cabecera />}
      opciones={
        <>
          <GrupoOpciones
            titulo={TEXTOS.personajes.titulo}
            opciones={opcionesPersonaje}
            elegida={personaje.personaId}
            onElegir={(id) => setPersonaje(PERSONAJES.find((p) => p.personaId === id) ?? personaje)}
          />
          {DemoEnVivo && (
            <GrupoOpciones<Modo>
              titulo={TEXTOS.modo.titulo}
              opciones={[
                { valor: 'grabada', titulo: TEXTOS.modo.grabada },
                { valor: 'en_vivo', titulo: TEXTOS.modo.enVivo },
              ]}
              elegida={modo}
              onElegir={(elegido) => {
                setModo(elegido)
                setSinCupo(null)
              }}
            />
          )}
        </>
      }
      aviso={
        sinCupo && (
          <Aviso urgente titulo={TEXTOS.sinCupo.titulo}>
            {TEXTOS.sinCupo.motivos[sinCupo]} {TEXTOS.sinCupo.volver}
          </Aviso>
        )
      }
    >
      {DemoEnVivo && modo === 'en_vivo' ? (
        <Suspense fallback={<Cargando />}>
          <DemoEnVivo
            key={personaje.personaId}
            apiUrl={import.meta.env.VITE_API_URL}
            personaje={personaje}
            onSinCupo={(motivo) => {
              setSinCupo(motivo)
              setModo('grabada')
            }}
          />
        </Suspense>
      ) : (
        <ContenidoGrabado
          key={personaje.personaId}
          indice={indice}
          personaje={personaje}
          onReintentar={reintentar}
        />
      )}
    </PlantillaDemo>
  )
}

function Cargando() {
  return (
    <HojaMensaje>
      <Esperando texto={TEXTOS.grabacion.cargando} />
    </HojaMensaje>
  )
}

interface PropsContenido {
  indice: EstadoIndice
  personaje: Personaje
  onReintentar: () => void
}

function ContenidoGrabado({ indice, personaje, onReintentar }: PropsContenido) {
  if (indice.carga === 'cargando') return <Cargando />
  if (indice.carga === 'error') {
    return (
      <HojaMensaje>
        <Aviso
          urgente
          titulo={TEXTOS.grabacion.errorIndice}
          accion={<Boton onClick={onReintentar}>{TEXTOS.grabacion.reintentar}</Boton>}
        >
          {indice.error.message}
        </Aviso>
      </HojaMensaje>
    )
  }
  if (indice.grabaciones.length === 0) {
    return <EstadoVacio titulo={TEXTOS.grabacion.vaciaTitulo}>{TEXTOS.grabacion.vacia}</EstadoVacio>
  }
  const grabaciones = grabacionesDe(indice, personaje)
  if (grabaciones.length === 0) {
    return (
      <EstadoVacio titulo={TEXTOS.grabacion.personaTitulo(personaje.nombreCorto)}>
        {TEXTOS.grabacion.persona}
      </EstadoVacio>
    )
  }
  return <DemoGrabada grabaciones={grabaciones} usuario={personaje.nombreCorto} />
}
