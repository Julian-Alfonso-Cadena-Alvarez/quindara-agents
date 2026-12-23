import estilos from './ListaDatos.module.css'

/** Un nombre corto y su explicación, por filas. */
export function ListaDatos({
  datos,
}: {
  datos: readonly { readonly nombre: string; readonly texto: string }[]
}) {
  return (
    <dl className={estilos.lista}>
      {datos.map(({ nombre, texto }) => (
        <div key={nombre} className={estilos.dato}>
          <dt className={estilos.nombre}>{nombre}</dt>
          <dd className={estilos.texto}>{texto}</dd>
        </div>
      ))}
    </dl>
  )
}
