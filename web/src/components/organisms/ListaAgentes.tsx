import { Avatar } from '../atoms/Avatar.tsx'
import estilos from './ListaAgentes.module.css'

export interface AgenteListado {
  codigo: string
  nombre: string
  texto: string
  disponible: boolean
  estado: string
}

export function ListaAgentes({ agentes }: { agentes: readonly AgenteListado[] }) {
  return (
    <ul>
      {agentes.map(({ codigo, nombre, texto, disponible, estado }) => (
        <li key={codigo} className={estilos.agente}>
          <div className={estilos.quien}>
            <Avatar quien={codigo} />
            <div>
              <h3 className={estilos.nombre}>{nombre}</h3>
              <p className={disponible ? estilos.disponible : estilos.estado}>{estado}</p>
            </div>
          </div>
          <p>{texto}</p>
        </li>
      ))}
    </ul>
  )
}
