import { useMemo } from 'react'

import type { Escritura } from '../../api/escritor.ts'
import { dividirTrozos } from '../../api/escritura.ts'
import { useEscritura } from '../../api/useEscritura.ts'
import { separarCifras } from '../../contenido/cifras.ts'
import { Cursor } from '../atoms/Cursor.tsx'
import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './TextoEscribiendose.module.css'
import { Trozos } from './Trozos.tsx'

interface Props {
  texto: string
  escritura: Escritura
  /** Resalta montos y fechas, como cuando el texto está completo. */
  conCifras: boolean
}

/** Un lector de pantalla encuentra el texto entero desde el comienzo; lo que avanza no lo nota. */
export function TextoEscribiendose({ texto, escritura, conCifras }: Props) {
  const visibles = useEscritura(escritura)
  const trozos = useMemo(
    () => (conCifras ? separarCifras(texto) : [{ texto, cifra: false }]),
    [texto, conCifras],
  )
  const { vistos, faltan } = dividirTrozos(trozos, visibles)
  return (
    <>
      <SoloLector>{texto}</SoloLector>
      <span aria-hidden="true">
        <Trozos trozos={vistos} />
        <Cursor />
        <span className={estilos.falta}>
          <Trozos trozos={faltan} />
        </span>
      </span>
    </>
  )
}
