import type { CSSProperties } from 'react'

import type { EstadoPaso } from '../../api/recorrido.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './NodoRecorrido.module.css'

interface Props {
  /** Identifica la caja dentro del diagrama. */
  clave: string
  titulo: string
  nota?: string
  /** Frase del orquestador: se lee entera, sin abrir el detalle. */
  motivo?: string
  /** `libre`: una herramienta que no se ha usado; `no_elegido`: un agente. Su nota ya lo dice. */
  estado: EstadoPaso | 'libre' | 'no_elegido'
  /** El agente que eligió el orquestador. */
  destacado?: boolean
  /** Lugar en el orden real de lo que consultó el agente. */
  numero?: number
  /** Tramo del lote en que le llega el pulso; sin él, ya está encendida. */
  enciende?: number
  /** Muestra que hay trabajo en curso. */
  espera?: boolean
  abierto: boolean
  idDetalle: string
  onAbrir: () => void
  onCerrar: () => void
}

/** Una caja del diagrama. Al tocarla o enfocarla se abre su detalle; Escape lo cierra. */
export function NodoRecorrido({
  clave,
  titulo,
  nota,
  motivo,
  estado,
  destacado = false,
  numero,
  enciende,
  espera = false,
  abierto,
  idDetalle,
  onAbrir,
  onCerrar,
}: Props) {
  const clases = [estilos.nodo, estilos[estado]]
  if (numero !== undefined) clases.push(estilos.consulta)
  if (destacado) clases.push(estilos.destacado)
  if (enciende !== undefined) clases.push(estilos.encender)
  return (
    <button
      type="button"
      className={clases.join(' ')}
      style={enciende === undefined ? undefined : ({ '--enciende': enciende } as CSSProperties)}
      data-paso={clave}
      aria-expanded={abierto}
      aria-controls={abierto ? idDetalle : undefined}
      onFocus={onAbrir}
      onClick={onAbrir}
      onKeyDown={(evento) => {
        if (evento.key === 'Escape') onCerrar()
      }}
    >
      {numero !== undefined && <span className={estilos.numero}>{numero}</span>}{' '}
      <span className={estilos.titulo}>{titulo}</span>{' '}
      {nota && <span className={estilos.nota}>{nota}</span>}{' '}
      {motivo && (
        <span className={estilos.motivo}>
          <span className={estilos.rotulo}>{TEXTOS.recorrido.motivo}:</span> {motivo}{' '}
        </span>
      )}
      {estado !== 'libre' && estado !== 'no_elegido' && <SoloLector>{TEXTOS.recorrido.estados[estado]}</SoloLector>}
      {espera && <span className={estilos.espera} aria-hidden="true" />}
    </button>
  )
}
