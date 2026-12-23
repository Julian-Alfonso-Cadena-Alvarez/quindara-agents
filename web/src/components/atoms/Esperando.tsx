import estilos from './Esperando.module.css'

export function Esperando({ texto }: { texto: string }) {
  return (
    <p className={estilos.esperando}>
      <span className={estilos.punto} aria-hidden="true" />
      {texto}
    </p>
  )
}
