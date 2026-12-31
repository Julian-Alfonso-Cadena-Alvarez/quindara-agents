import { SoloLector } from '../atoms/SoloLector.tsx'
import { DatosGrabacion } from '../molecules/DatosGrabacion.tsx'
import { INICIO } from '../../contenido/inicio.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import estilos from './ListaGrabaciones.module.css'

export interface GrabacionListada {
  id: string
  nombre: string
  fecha: string
  modelo: string
  enlace: string
  archivo: string
}

const textos = INICIO.comprobar

export function ListaGrabaciones({ grabaciones }: { grabaciones: readonly GrabacionListada[] }) {
  return (
    <ul className={estilos.lista}>
      {grabaciones.map(({ id, nombre, fecha, modelo, enlace, archivo }) => (
        <li key={id} className={estilos.grabacion}>
          <h4 className={estilos.nombre}>{nombre}</h4>
          <DatosGrabacion fecha={fecha} modelo={modelo} />
          <p className={estilos.enlaces}>
            <a href={enlace}>
              {textos.ver} <SoloLector>{textos.de(nombre)}</SoloLector>
            </a>
            <a href={archivo}>
              {TEXTOS.grabacion.archivo} <SoloLector>{textos.de(nombre)}</SoloLector>
            </a>
          </p>
        </li>
      ))}
    </ul>
  )
}
