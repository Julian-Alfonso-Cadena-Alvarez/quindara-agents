import estilos from './ListaAgentes.module.css'

export interface AgenteListado {
  nombre: string
  texto: string
  disponible: boolean
  estado: string
}

export function ListaAgentes({ agentes }: { agentes: readonly AgenteListado[] }) {
  return (
    <ul className={estilos.lista}>
      {agentes.map(({ nombre, texto, disponible, estado }) => (
        <li
          key={nombre}
          className={disponible ? `${estilos.agente} ${estilos.disponible}` : estilos.agente}
        >
          <h3 className={estilos.nombre}>{nombre}</h3>
          <p className={estilos.estado}>{estado}</p>
          <p className={estilos.texto}>{texto}</p>
        </li>
      ))}
    </ul>
  )
}
