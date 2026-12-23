import { Flecha } from '../atoms/Flecha.tsx'
import estilos from './DiagramaRecorrido.module.css'

export interface PasoDiagrama {
  titulo: string
  texto: string
  /** Lo que el paso consulta antes de seguir. */
  consulta?: string
}

/** Camino de una pregunta: horizontal si cabe, vertical en pantallas angostas. */
export function DiagramaRecorrido({ pasos }: { pasos: readonly PasoDiagrama[] }) {
  return (
    <ol className={estilos.diagrama}>
      {pasos.map(({ titulo, texto, consulta }, i) => (
        <li key={titulo} className={estilos.paso}>
          {i > 0 && (
            <>
              <span className={estilos.bajando}>
                <Flecha hacia="abajo" activa />
              </span>
              <span className={estilos.avanzando}>
                <Flecha hacia="derecha" activa />
              </span>
            </>
          )}
          <h3 className={estilos.caja}>{titulo}</h3>
          {consulta && (
            <>
              <span className={estilos.idaYVuelta} aria-hidden="true" />
              <p className={`${estilos.caja} ${estilos.consulta}`}>{consulta}</p>
            </>
          )}
          <p className={estilos.texto}>{texto}</p>
        </li>
      ))}
    </ol>
  )
}
