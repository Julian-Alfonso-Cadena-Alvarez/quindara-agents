import estilos from './TiraCuotas.module.css'

interface Props {
  pagadas: number
  vencidas: number
  porVencer: number
}

/** Una casilla por cuota. Decorativa: quien la usa escribe las mismas cantidades. */
export function TiraCuotas({ pagadas, vencidas, porVencer }: Props) {
  const clases = [
    ...Array<string>(pagadas).fill(estilos.pagada),
    ...Array<string>(vencidas).fill(estilos.vencida),
    ...Array<string>(porVencer).fill(estilos.porVencer),
  ]
  return (
    <span className={estilos.tira} aria-hidden="true">
      {clases.map((clase, i) => (
        <span key={i} className={clase} />
      ))}
    </span>
  )
}
