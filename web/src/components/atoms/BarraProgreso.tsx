import estilos from './BarraProgreso.module.css'

interface Props {
  etiqueta: string
  valor: number
  maximo: number
  /** Cómo se lee el valor: "Paso 5 de 8" en vez de un porcentaje. */
  texto: string
}

export function BarraProgreso({ etiqueta, valor, maximo, texto }: Props) {
  return (
    <progress
      className={estilos.barra}
      aria-label={etiqueta}
      aria-valuetext={texto}
      value={valor}
      max={maximo}
    />
  )
}
