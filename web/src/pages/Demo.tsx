import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'

import type { Acceso } from '../api/acceso.ts'
import type { MotivoSinCupo } from '../api/eventos.ts'
import type { ResumenGrabacion } from '../api/grabacion.ts'
import {
  enlaceDemo,
  enlaceEnVivo,
  enteroDe,
  paginaDe,
  pideEnVivo,
  reemplazar,
} from '../api/rutas.ts'
import { useIndice, type EstadoIndice } from '../api/useIndice.ts'
import { usePagina } from '../api/usePagina.ts'
import { Boton } from '../components/atoms/Boton.tsx'
import { Esperando } from '../components/atoms/Esperando.tsx'
import { Relevo } from '../components/atoms/Relevo.tsx'
import { Aviso } from '../components/molecules/Aviso.tsx'
import { EstadoVacio } from '../components/molecules/EstadoVacio.tsx'
import { QuienPregunta } from '../components/molecules/QuienPregunta.tsx'
import { Cabecera } from '../components/organisms/Cabecera.tsx'
import { GrupoOpciones } from '../components/organisms/GrupoOpciones.tsx'
import { HojaMensaje } from '../components/templates/HojaMensaje.tsx'
import { PlantillaDemo } from '../components/templates/PlantillaDemo.tsx'
import { esDe, PERSONAJES, type Personaje } from '../contenido/personajes.ts'
import { TEXTOS } from '../contenido/textos.ts'
import estilos from './Demo.module.css'
import { DemoGrabada } from './DemoGrabada.tsx'

// Sin VITE_API_URL la condición es falsa al compilar y este código no llega al paquete.
const EnVivo = import.meta.env.VITE_API_URL ? lazy(() => import('./EnVivo.tsx')) : null

type Modo = 'grabada' | 'en_vivo'

function grabacionesDe(indice: EstadoIndice, personaje: Personaje): ResumenGrabacion[] {
  if (indice.carga !== 'lista') return []
  return indice.grabaciones.filter((resumen) => esDe(resumen, personaje))
}

/**
 * La persona, la pregunta y el modo vienen en la dirección: `/demo?persona=2&pregunta=4`. Los recibe
 * en vez de leerlos: al salir de la página no debe enterarse de la dirección nueva.
 */
export function Demo({ parametros }: { parametros: URLSearchParams }) {
  usePagina(TEXTOS.tituloDemo)
  const pedida = enteroDe(parametros, 'persona')
  const elegido = PERSONAJES.find((p) => p.personaId === pedida) ?? PERSONAJES[0]
  const { indice, reintentar } = useIndice()
  const [sinCupo, setSinCupo] = useState<MotivoSinCupo | null>(null)
  // Veces que el cupo cerró el chat: volver abre otra conversación, aunque la cerrada siga saliendo.
  const [cierres, setCierres] = useState(0)
  // Aquí y no en el chat: sobrevive al cambiar de persona o al volver de una grabación.
  const [acceso, setAcceso] = useState<Acceso | null>(null)

  const enVivo = EnVivo !== null && pideEnVivo(parametros)
  // Al volver en vivo, por donde sea, el aviso sin cupo ya no vale.
  if (enVivo && sinCupo !== null) setSinCupo(null)
  // En modo grabado solo aparece quien tenga grabación, aunque en vivo se haya elegido a otro.
  const personajes = enVivo
    ? PERSONAJES
    : PERSONAJES.filter((p) => grabacionesDe(indice, p).length > 0)
  const personaje = personajes.includes(elegido) ? elegido : (personajes[0] ?? null)
  // Si se muestra a otra persona, la pregunta pedida no es de su conversación.
  const pregunta = personaje?.personaId === pedida ? enteroDe(parametros, 'pregunta') : null
  // El modo se cambia sin agregar historial; la pregunta, de una grabación, no lo acompaña.
  const ir = (persona: number, vivo: boolean) =>
    reemplazar(vivo ? enlaceEnVivo(persona) : enlaceDemo(persona))
  // Cada conversación sale antes de que entre la otra. La clave usa a la persona pedida mientras
  // carga el índice: que llegue no es un cambio de conversación.
  const quien = (personaje ?? elegido).personaId
  const modo = enVivo ? `en_vivo ${cierres}` : 'grabada'
  // La entrada con código no es de nadie: cambiar de persona no debe borrar lo escrito.
  const clave =
    enVivo && acceso === null
      ? 'entrada'
      : `${modo} ${quien} ${quien === pedida ? enteroDe(parametros, 'pregunta') : null}`
  // Antes que los efectos de la conversación, que pueden avisar en este mismo cambio.
  const vigente = useRef(clave)
  useLayoutEffect(() => {
    vigente.current = clave
  }, [clave])
  const resumen = (p: Personaje) => TEXTOS.personajes.resumen(p.nombreCorto, p.situacion)

  return (
    <PlantillaDemo
      cabecera={<Cabecera />}
      personas={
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
              onElegir={(id) => ir(id, enVivo)}
            />
          )}
          {personajes.length === 1 && (
            <QuienPregunta resumen={resumen(personajes[0])} nombre={personajes[0].nombre} />
          )}
        </>
      }
      modo={
        EnVivo && (
          <GrupoOpciones<Modo>
            variante="segmentos"
            titulo={TEXTOS.modo.titulo}
            opciones={[
              { valor: 'grabada', titulo: TEXTOS.modo.grabada },
              { valor: 'en_vivo', titulo: TEXTOS.modo.enVivo },
            ]}
            elegida={enVivo ? 'en_vivo' : 'grabada'}
            onElegir={(modo) => ir((personaje ?? elegido).personaId, modo === 'en_vivo')}
          />
        )
      }
      aviso={
        sinCupo && (
          <Aviso
            urgente
            titulo={sinCupo === 'proveedor' ? TEXTOS.sinCupo.tituloCupo : TEXTOS.sinCupo.titulo}
          >
            {TEXTOS.sinCupo.motivos[sinCupo]} {TEXTOS.sinCupo.volver}
          </Aviso>
        )
      }
    >
      <Relevo clave={clave} className={estilos.conversacion}>
        {EnVivo && enVivo && personaje ? (
          <Suspense fallback={<Cargando />}>
            <EnVivo
              apiUrl={import.meta.env.VITE_API_URL}
              personaje={personaje}
              acceso={acceso}
              onAcceso={setAcceso}
              onSinCupo={(motivo) => {
                // La conversación que ya está saliendo no deshace lo que la persona acaba de elegir.
                if (vigente.current !== clave) return
                // Tampoco si se fue a otra página: esta sigue montada mientras sale.
                if (paginaDe(window.location.pathname) !== 'demo') return
                setSinCupo(motivo)
                setCierres((veces) => veces + 1)
                // El cupo del modelo vuelve solo: el código sigue sirviendo.
                if (motivo !== 'proveedor') setAcceso(null)
                ir(personaje.personaId, false)
              }}
            />
          </Suspense>
        ) : (
          <ContenidoGrabado
            indice={indice}
            personaje={personaje}
            pregunta={pregunta ?? undefined}
            onReintentar={reintentar}
          />
        )}
      </Relevo>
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
  /** Con la que empieza la conversación. */
  pregunta?: number
  onReintentar: () => void
}

function ContenidoGrabado({ indice, personaje, pregunta, onReintentar }: PropsContenido) {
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
  return (
    <DemoGrabada
      grabaciones={grabacionesDe(indice, personaje)}
      personaje={personaje}
      pregunta={pregunta}
    />
  )
}
