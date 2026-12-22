import { lazy, Suspense, useState } from 'react'

import type { MotivoSinCupo } from '../api/eventos.ts'
import type { ResumenGrabacion } from '../api/grabacion.ts'
import { useIndice, type EstadoIndice } from '../api/useIndice.ts'
import { Boton } from '../components/atoms/Boton.tsx'
import { Esperando } from '../components/atoms/Esperando.tsx'
import { Aviso } from '../components/molecules/Aviso.tsx'
import { EstadoVacio } from '../components/molecules/EstadoVacio.tsx'
import { QuienPregunta } from '../components/molecules/QuienPregunta.tsx'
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
  const [elegido, setElegido] = useState(PERSONAJES[0])
  const [modo, setModo] = useState<Modo>('grabada')
  const [sinCupo, setSinCupo] = useState<MotivoSinCupo | null>(null)

  const enVivo = DemoEnVivo !== null && modo === 'en_vivo'
  // En modo grabado solo aparece quien tenga grabación, aunque en vivo se haya elegido a otro.
  const personajes = enVivo
    ? PERSONAJES
    : PERSONAJES.filter((p) => grabacionesDe(indice, p).length > 0)
  const personaje = personajes.includes(elegido) ? elegido : (personajes[0] ?? null)
  const resumen = (p: Personaje) => TEXTOS.personajes.resumen(p.nombreCorto, p.situacion)

  return (
    <PlantillaDemo
      cabecera={<Cabecera />}
      opciones={
        <>
          {personajes.length > 1 && personaje !== null && (
            <GrupoOpciones
              titulo={TEXTOS.personajes.titulo}
              opciones={personajes.map((p) => ({
                valor: p.personaId,
                titulo: resumen(p),
                completo: `(${p.nombre})`,
              }))}
              elegida={personaje.personaId}
              onElegir={(id) => setElegido(PERSONAJES.find((p) => p.personaId === id) ?? elegido)}
            />
          )}
          {personajes.length === 1 && (
            <QuienPregunta resumen={resumen(personajes[0])} nombre={personajes[0].nombre} />
          )}
          {DemoEnVivo && (
            <GrupoOpciones<Modo>
              titulo={TEXTOS.modo.titulo}
              opciones={[
                { valor: 'grabada', titulo: TEXTOS.modo.grabada },
                { valor: 'en_vivo', titulo: TEXTOS.modo.enVivo },
              ]}
              elegida={modo}
              onElegir={(nuevo) => {
                setModo(nuevo)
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
      {DemoEnVivo && enVivo && personaje ? (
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
          key={personaje?.personaId}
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
  /** `null` si ningún personaje tiene grabación. */
  personaje: Personaje | null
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
  if (personaje === null) {
    return <EstadoVacio titulo={TEXTOS.grabacion.vaciaTitulo}>{TEXTOS.grabacion.vacia}</EstadoVacio>
  }
  const grabaciones = grabacionesDe(indice, personaje)
  return <DemoGrabada grabaciones={grabaciones} usuario={personaje.nombreCorto} />
}
