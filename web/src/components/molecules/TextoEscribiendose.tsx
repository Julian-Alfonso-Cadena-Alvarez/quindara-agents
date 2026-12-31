import { useMemo } from 'react'

import type { Escritura } from '../../api/escritor.ts'
import { separarPalabras } from '../../api/escritura.ts'
import { useEscritura } from '../../api/useEscritura.ts'
import { Cifra } from '../atoms/Cifra.tsx'
import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './TextoEscribiendose.module.css'

/** Ya se escribió: las últimas palabras terminan de aparecer. */
const COMPLETA: Escritura = {
  obtenerVisibles: () => Number.POSITIVE_INFINITY,
  suscribir: () => () => {},
}

interface Props {
  texto: string
  /** Sin esto, se ve completo. */
  escritura?: Escritura
}

/** Un lector de pantalla encuentra el texto entero desde el comienzo; lo que avanza no lo nota. */
export function TextoEscribiendose({ texto, escritura = COMPLETA }: Props) {
  const visibles = useEscritura(escritura)
  const palabras = useMemo(() => separarPalabras(texto), [texto])
  return (
    <>
      <SoloLector>{texto}</SoloLector>
      <span aria-hidden="true">
        {palabras.map(({ texto: palabra, cifra, desde }) => (
          <span
            key={desde}
            className={
              desde < visibles ? estilos.palabra : `${estilos.palabra} ${estilos.falta}`
            }
          >
            {cifra ? <Cifra>{palabra}</Cifra> : palabra}
          </span>
        ))}
      </span>
    </>
  )
}
