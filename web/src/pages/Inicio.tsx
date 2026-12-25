import { useMemo } from 'react'

import { urlArchivo } from '../api/carga.ts'
import type { ResumenGrabacion } from '../api/grabacion.ts'
import { enlaceDemo, RUTAS } from '../api/rutas.ts'
import { useGrabaciones } from '../api/useGrabaciones.ts'
import { useIndice } from '../api/useIndice.ts'
import { usePagina } from '../api/usePagina.ts'
import { Boton } from '../components/atoms/Boton.tsx'
import { Esperando } from '../components/atoms/Esperando.tsx'
import { Aviso } from '../components/molecules/Aviso.tsx'
import { ListaDatos } from '../components/molecules/ListaDatos.tsx'
import { Seccion } from '../components/molecules/Seccion.tsx'
import { DiagramaRecorrido } from '../components/organisms/DiagramaRecorrido.tsx'
import { EjemploReal } from '../components/organisms/EjemploReal.tsx'
import { ListaAgentes } from '../components/organisms/ListaAgentes.tsx'
import { ListaGrabaciones } from '../components/organisms/ListaGrabaciones.tsx'
import { Portada } from '../components/organisms/Portada.tsx'
import { PlantillaInicio } from '../components/templates/PlantillaInicio.tsx'
import { INICIO } from '../contenido/inicio.ts'
import { esDe, PERSONAJES } from '../contenido/personajes.ts'
import { URL_REPOSITORIO } from '../contenido/repositorio.ts'
import { RESULTADOS } from '../contenido/resultados.ts'
import { formatearDia, nombreAgente, TEXTOS } from '../contenido/textos.ts'
import estilos from './Inicio.module.css'

const SIN_GRABACIONES: ResumenGrabacion[] = []
const EJEMPLO = PERSONAJES.find((p) => p.personaId === INICIO.ejemplo.persona)!

export function Inicio() {
  usePagina(INICIO.pagina)
  const { indice, reintentar } = useIndice()
  const resumenes = indice.carga === 'lista' ? indice.grabaciones : SIN_GRABACIONES
  const archivos = useGrabaciones(resumenes)

  const listadas = useMemo(
    () =>
      resumenes.map((resumen) => {
        const personaje = PERSONAJES.find((p) => esDe(resumen, p))
        const archivo = archivos[resumen.id]
        const { cargandoModelo, sinModelo } = INICIO.comprobar
        return {
          id: resumen.id,
          nombre: personaje?.nombre ?? resumen.personaje,
          fecha: resumen.fecha_grabacion,
          modelo: archivo === undefined ? cargandoModelo : (archivo?.modelo ?? sinModelo),
          enlace: personaje ? enlaceDemo(personaje.personaId) : RUTAS.demo,
          archivo: urlArchivo(`${resumen.id}.json`),
        }
      }),
    [resumenes, archivos],
  )

  const resumenEjemplo = resumenes.find((resumen) => esDe(resumen, EJEMPLO))
  const ejemplo = resumenEjemplo && archivos[resumenEjemplo.id]
  const cargandoEjemplo =
    indice.carga === 'cargando' || (resumenEjemplo !== undefined && ejemplo === undefined)

  const { problema, recorrido, agentes, comprobar, seguridad, resultados, tecnologias } = INICIO
  return (
    <PlantillaInicio>
      <Portada
        urlCodigo={URL_REPOSITORIO}
        ejemplo={
          ejemplo ? (
            <EjemploReal
              personaje={EJEMPLO}
              grabacion={ejemplo}
              pregunta={INICIO.ejemplo.pregunta}
            />
          ) : (
            cargandoEjemplo && <Esperando texto={INICIO.ejemplo.cargando} />
          )
        }
      />

      <Seccion titulo={problema.titulo}>
        {problema.parrafos.map((parrafo) => (
          <p key={parrafo} className={estilos.parrafo}>
            {parrafo}
          </p>
        ))}
        <p>
          <a href={RUTAS.lineamientos}>{problema.lineamientos}</a>
        </p>
      </Seccion>

      <Seccion plano titulo={recorrido.titulo}>
        <p className={estilos.parrafo}>{recorrido.texto}</p>
        <DiagramaRecorrido pasos={recorrido.pasos} />
        <p className={estilos.parrafo}>{recorrido.nota}</p>
      </Seccion>

      <Seccion titulo={agentes.titulo}>
        <ListaAgentes
          agentes={agentes.lista.map(({ codigo, disponible, texto }) => ({
            nombre: nombreAgente(codigo),
            texto,
            disponible,
            estado: disponible ? agentes.disponible : agentes.enConstruccion,
          }))}
        />
      </Seccion>

      <Seccion titulo={comprobar.titulo}>
        <p className={estilos.parrafo}>{comprobar.texto}</p>
        <ol className={estilos.pasos}>
          {comprobar.pasos.map((paso) => (
            <li key={paso}>{paso}</li>
          ))}
        </ol>
        <h3 className={estilos.subtitulo}>{comprobar.lista}</h3>
        {indice.carga === 'cargando' && <Esperando texto={TEXTOS.grabacion.cargando} />}
        {indice.carga === 'error' && (
          <Aviso
            urgente
            titulo={TEXTOS.grabacion.errorIndice}
            accion={<Boton onClick={reintentar}>{TEXTOS.grabacion.reintentar}</Boton>}
          >
            {indice.error.message}
          </Aviso>
        )}
        {indice.carga === 'lista' && resumenes.length === 0 && (
          <p>{TEXTOS.grabacion.vaciaTitulo}</p>
        )}
        <ListaGrabaciones grabaciones={listadas} />
      </Seccion>

      <Seccion titulo={seguridad.titulo}>
        {seguridad.puntos.map(({ titulo, texto }) => (
          <div key={titulo}>
            <h3 className={estilos.subtitulo}>{titulo}</h3>
            <p className={estilos.parrafo}>{texto}</p>
          </div>
        ))}
        <p className={estilos.parrafo}>{seguridad.negativas}</p>
        <ul className={estilos.enlaces}>
          {seguridad.ejemplos.map(({ persona, pregunta, texto }) => (
            <li key={texto}>
              <a href={enlaceDemo(persona, pregunta)}>{texto}</a>
            </li>
          ))}
        </ul>
      </Seccion>

      <Seccion titulo={resultados.titulo}>
        <p className={estilos.parrafo}>{resultados.texto}</p>
        {RESULTADOS.map(({ nombre, aprobados, casos, modelo, fecha, revisa }) => (
          <div key={nombre}>
            <h3 className={estilos.subtitulo}>{resultados.resumen(nombre, aprobados, casos)}</h3>
            <p className={estilos.dato}>{resultados.con(modelo, formatearDia(fecha))}</p>
            <p className={estilos.parrafo}>{revisa}</p>
          </div>
        ))}
        <p className={estilos.parrafo}>{resultados.limite}</p>
      </Seccion>

      <Seccion titulo={tecnologias.titulo}>
        <ListaDatos datos={tecnologias.lista} />
      </Seccion>
    </PlantillaInicio>
  )
}
