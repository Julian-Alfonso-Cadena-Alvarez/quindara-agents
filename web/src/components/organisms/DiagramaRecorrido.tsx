import estilos from './DiagramaRecorrido.module.css'

export interface PasoDiagrama {
  titulo: string
  texto: string
  /** Lo que el paso consulta antes de seguir. */
  consulta?: string
}

/** Camino de una pregunta, con los pasos numerados. */
export function DiagramaRecorrido({ pasos }: { pasos: readonly PasoDiagrama[] }) {
  return (
    <ol className={estilos.diagrama}>
      {pasos.map(({ titulo, texto, consulta }) => (
        <li key={titulo} className={consulta ? `${estilos.paso} ${estilos.consulta}` : estilos.paso}>
          <h3 className={estilos.titulo}>{titulo}</h3>
          <p className={estilos.texto}>{texto}</p>
          {consulta && <p className={estilos.usa}>{consulta}</p>}
        </li>
      ))}
    </ol>
  )
}
