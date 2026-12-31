import type { CSSProperties, ReactNode } from 'react'

import { traerALaVista } from '../../api/desplazar.ts'
import type { EstadoPaso } from '../../api/recorrido.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { Avatar } from '../atoms/Avatar.tsx'
import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './NodoRecorrido.module.css'

/**
 * Además de los del recorrido, los que su nota ya explica. `libre`: una herramienta que no se ha
 * usado; `no_elegido`: un agente; `omitida`: un filtro sin nada que revisar; `siguiente`: el
 * contexto de la próxima pregunta, con esta ya sumada; `sin_sumar`: el mismo, si no se suma.
 */
export type Estado = EstadoPaso | 'libre' | 'no_elegido' | 'omitida' | 'siguiente' | 'sin_sumar'

/** `elegido`: el agente que eligió el orquestador; `relleno`: donde se decidió la respuesta. */
export type Realce = 'elegido' | 'relleno'

interface Props {
  /** Identifica la caja dentro del diagrama. */
  clave: string
  titulo: string
  nota?: string
  /** Frase del orquestador: se lee entera, sin abrir el detalle. */
  motivo?: string
  estado: Estado
  realce?: Realce
  /** Quién actúa en este paso: `cliente`, `orquestador` o el código de un agente. */
  avatar?: string
  /** El avatar va encima y no al lado: la caja es angosta. */
  apilado?: boolean
  /** Lugar en el orden real de lo que consultó el agente. */
  numero?: number
  /** Tramo del lote en que le llega el pulso; sin él, ya está encendida. */
  enciende?: number
  /** Muestra que hay trabajo en curso. */
  espera?: boolean
  abierto: boolean
  idDetalle: string
  onAbrir: () => void
  /** Además de abrirse, se tocó o se pulsó. */
  onTocar: () => void
  onCerrar: () => void
  /** Va debajo, a todo el ancho. Dentro de un botón, solo `span`. */
  children?: ReactNode
}

const LEIDOS: Readonly<Partial<Record<Estado, string>>> = TEXTOS.recorrido.estados

/** Una caja del diagrama. Al tocarla o enfocarla se abre su detalle; Escape lo cierra. */
export function NodoRecorrido({
  clave,
  titulo,
  nota,
  motivo,
  estado,
  realce,
  avatar,
  apilado = false,
  numero,
  enciende,
  espera = false,
  abierto,
  idDetalle,
  onAbrir,
  onTocar,
  onCerrar,
  children,
}: Props) {
  const clases = [estilos.nodo, estilos[estado]]
  if (numero !== undefined) clases.push(estilos.consulta)
  if (realce) clases.push(estilos[realce])
  if (avatar !== undefined) clases.push(apilado ? estilos.apilado : estilos.alLado)
  if (children) clases.push(estilos.amplio)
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
      onClick={() => {
        onAbrir()
        onTocar()
      }}
      onKeyDown={(evento) => {
        if (evento.key !== 'Escape') return
        onCerrar()
        traerALaVista(evento.currentTarget)
      }}
    >
      {numero !== undefined && <span className={estilos.numero}>{numero}</span>}{' '}
      {avatar !== undefined && <Avatar quien={avatar} tamano="s" />}
      <span className={estilos.textos}>
        <span className={estilos.titulo}>{titulo}</span>{' '}
        {nota && <span className={estilos.nota}>{nota}</span>}{' '}
        {motivo && (
          <span className={estilos.motivo}>
            <span className={estilos.rotulo}>{TEXTOS.recorrido.motivo}:</span> {motivo}{' '}
          </span>
        )}
      </span>
      {children && <span className={estilos.contenido}>{children}</span>}
      {LEIDOS[estado] && <SoloLector>{LEIDOS[estado]}</SoloLector>}
      {espera && <span className={estilos.espera} aria-hidden="true" />}
    </button>
  )
}
