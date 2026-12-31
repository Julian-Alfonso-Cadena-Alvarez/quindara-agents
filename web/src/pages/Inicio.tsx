import { useEffect, useRef } from 'react'

import { mostrarSeccion } from '../api/desplazar.ts'
import type { Grabacion, ResumenGrabacion } from '../api/grabacion.ts'
import { enlaceEnVivo, RUTAS, useAncla } from '../api/rutas.ts'
import { useGrabaciones } from '../api/useGrabaciones.ts'
import { useIndice } from '../api/useIndice.ts'
import { usePagina } from '../api/usePagina.ts'
import { Boton } from '../components/atoms/Boton.tsx'
import { EnlaceBoton } from '../components/atoms/EnlaceBoton.tsx'
import { Aviso } from '../components/molecules/Aviso.tsx'
import { PedirCodigo } from '../components/molecules/PedirCodigo.tsx'
import { Seccion } from '../components/molecules/Seccion.tsx'
import { DiagramaRecorrido } from '../components/organisms/DiagramaRecorrido.tsx'
import { EjemploReal } from '../components/organisms/EjemploReal.tsx'
import { HojaTecnica } from '../components/organisms/HojaTecnica.tsx'
import { ListaAgentes } from '../components/organisms/ListaAgentes.tsx'
import { Portada } from '../components/organisms/Portada.tsx'
import { TarjetaCliente } from '../components/organisms/TarjetaCliente.tsx'
import { PlantillaInicio } from '../components/templates/PlantillaInicio.tsx'
import { INICIO } from '../contenido/inicio.ts'
import { esDe, PERSONAJES, type Personaje } from '../contenido/personajes.ts'
import { URL_REPOSITORIO } from '../contenido/repositorio.ts'
import { RESULTADOS } from '../contenido/resultados.ts'
import { formatearDia, nombreAgente, TEXTOS } from '../contenido/textos.ts'
import estilos from './Inicio.module.css'

const SIN_GRABACIONES: ResumenGrabacion[] = []
const EJEMPLO = PERSONAJES.find((p) => p.personaId === INICIO.ejemplo.persona)!

export function Inicio() {
  usePagina(INICIO.pagina)
  useAnclaDelInicio()
  const enVivo = Boolean(import.meta.env.VITE_API_URL)
  const { indice, reintentar } = useIndice()
  const resumenes = indice.carga === 'lista' ? indice.grabaciones : SIN_GRABACIONES
  const archivos = useGrabaciones(resumenes)

  /** `undefined`: todavía carga. `null`: no se pudo leer. */
  const grabacionDe = (personaje: Personaje): Grabacion | null | undefined => {
    if (indice.carga === 'cargando') return undefined
    const resumen = resumenes.find((r) => esDe(r, personaje))
    return resumen ? archivos[resumen.id] : null
  }
  const contextoDe = (personaje: Personaje) => {
    const grabacion = grabacionDe(personaje)
    return grabacion ? (grabacion.contexto ?? null) : grabacion
  }
  // Sin su grabación en la lista, no hay conversación que ofrecer.
  const ofrecida = (personaje: Personaje) =>
    indice.carga !== 'lista' || resumenes.some((r) => esDe(r, personaje))
  const clientes = PERSONAJES.filter(ofrecida)

  const { quindara, ejemplo, recorrido, agentes, resultados, seguridad } = INICIO
  return (
    <PlantillaInicio>
      <Portada urlCodigo={URL_REPOSITORIO} />
      <HojaTecnica enVivo={enVivo} />

      <Seccion titulo={quindara.titulo}>
        {quindara.parrafos.map((parrafo) => (
          <p key={parrafo} className={estilos.grande}>
            {parrafo}
          </p>
        ))}
      </Seccion>

      <Seccion
        apilada
        fondo="gris"
        titulo={INICIO.clientes.titulo}
        ancla={INICIO.clientes.ancla}
      >
        {clientes.length === 0 ? (
          <p>{TEXTOS.grabacion.vaciaTitulo}</p>
        ) : (
          <p className={estilos.entrada}>{INICIO.clientes.texto}</p>
        )}
        {indice.carga === 'error' && (
          <Aviso
            urgente
            titulo={TEXTOS.grabacion.errorIndice}
            accion={<Boton onClick={reintentar}>{TEXTOS.grabacion.reintentar}</Boton>}
          >
            {indice.error.message}
          </Aviso>
        )}
        <div className={estilos.clientes}>
          {clientes.map((p) => (
            <TarjetaCliente key={p.personaId} personaje={p} contexto={contextoDe(p)} />
          ))}
        </div>
      </Seccion>

      {enVivo && (
        <Seccion fondo="banda" titulo={INICIO.enVivo.titulo}>
          <p className={estilos.grande}>{INICIO.enVivo.texto}</p>
          <p>
            <EnlaceBoton variante="llamado" href={enlaceEnVivo()}>
              {INICIO.enVivo.chatear}
            </EnlaceBoton>
          </p>
          <PedirCodigo />
        </Seccion>
      )}

      <Seccion apilada titulo={ejemplo.titulo}>
        <div>
          <p className={estilos.entrada}>{ejemplo.texto}</p>
          <a className={estilos.enlace} href={RUTAS.lineamientos}>
            {ejemplo.lineamientos}
          </a>
        </div>
        {ofrecida(EJEMPLO) && (
          <EjemploReal
            personaje={EJEMPLO}
            grabacion={grabacionDe(EJEMPLO)}
            pregunta={ejemplo.pregunta}
          />
        )}
      </Seccion>

      <Seccion apilada continua titulo={recorrido.titulo}>
        <p className={estilos.entrada}>{recorrido.texto}</p>
        <DiagramaRecorrido pasos={recorrido.pasos} />
        <p className={estilos.parrafo}>{recorrido.nota}</p>
      </Seccion>

      <Seccion fondo="gris" titulo={agentes.titulo}>
        <ListaAgentes
          agentes={agentes.lista.map(({ codigo, disponible, texto }) => ({
            codigo,
            nombre: nombreAgente(codigo),
            texto,
            disponible,
            estado: disponible ? agentes.disponible : agentes.enConstruccion,
          }))}
        />
      </Seccion>

      <div className={estilos.par}>
        <Seccion apilada titulo={resultados.titulo}>
          <p className={estilos.parrafo}>{resultados.texto}</p>
          <div className={estilos.puntos}>
            {RESULTADOS.map(({ nombre, aprobados, casos, modelo, fecha, revisa }) => {
              const [de, cuantos] = resultados.resumen(nombre, aprobados, casos)
              return (
                <div key={nombre} className={estilos.punto}>
                  <h3 className={estilos.subtitulo}>
                    {de} <span className={estilos.resultado}>{cuantos}</span>
                  </h3>
                  <p className={estilos.dato}>{resultados.con(modelo, formatearDia(fecha))}</p>
                  <p className={estilos.parrafo}>{revisa}</p>
                </div>
              )
            })}
          </div>
          <p className={estilos.parrafo}>{resultados.limite}</p>
        </Seccion>

        <Seccion apilada titulo={seguridad.titulo}>
          <div className={estilos.puntos}>
            {seguridad.puntos.map(({ titulo, texto }) => (
              <div key={titulo} className={estilos.punto}>
                <h3 className={estilos.subtitulo}>{titulo}</h3>
                <p className={estilos.parrafo}>{texto}</p>
              </div>
            ))}
          </div>
        </Seccion>
      </div>
    </PlantillaInicio>
  )
}

/**
 * Baja a la sección de la dirección y le da el foco; al quitarse el ancla con atrás, vuelve arriba.
 * El navegador solo no basta: no restaura la posición y, recién cargada, la sección aún no existe.
 */
function useAnclaDelInicio(): void {
  const ancla = useAncla('inicio')
  const anterior = useRef(ancla)
  useEffect(() => {
    const destino = ancla === '' ? null : document.getElementById(ancla)
    if (destino) {
      mostrarSeccion(destino)
      destino.focus({ preventScroll: true })
    } else if (anterior.current !== '') {
      window.scrollTo(0, 0)
      document.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true })
    }
    anterior.current = ancla
  }, [ancla])
}
