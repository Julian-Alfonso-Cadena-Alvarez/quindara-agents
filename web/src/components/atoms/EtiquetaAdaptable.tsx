import estilos from './EtiquetaAdaptable.module.css'

/** Texto que en pantallas angostas no se ve, pero lo siguen leyendo los lectores de pantalla. */
export function EtiquetaAdaptable({ children }: { children: string }) {
  return <span className={estilos.etiqueta}>{children}</span>
}
