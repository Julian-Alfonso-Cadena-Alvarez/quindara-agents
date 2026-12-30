import estilos from './DetallePaso.module.css'

export interface Detalle {
  titulo: string
  texto?: string
  datos?: readonly { nombre: string; valor: string; codigo?: boolean }[]
}

export function DetallePaso({ titulo, texto, datos = [] }: Detalle) {
  return (
    <div className={estilos.detalle}>
      <h5 className={estilos.titulo}>{titulo}</h5>
      {datos.length > 0 && (
        <dl className={estilos.datos}>
          {datos.map(({ nombre, valor, codigo }) => (
            <div key={nombre} className={estilos.dato}>
              <dt className={estilos.nombre}>{nombre}</dt>
              <dd>{codigo ? <code className={estilos.codigo}>{valor}</code> : valor}</dd>
            </div>
          ))}
        </dl>
      )}
      {texto && <p>{texto}</p>}
    </div>
  )
}
