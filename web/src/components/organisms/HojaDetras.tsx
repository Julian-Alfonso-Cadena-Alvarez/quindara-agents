import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

import { SALIDA_MS } from '../../api/ritmo.ts'
import { useSalida } from '../../api/useSalida.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { BotonTexto } from '../atoms/BotonTexto.tsx'
import { SoloLector } from '../atoms/SoloLector.tsx'
import estilos from './HojaDetras.module.css'

interface Props {
  abierta: boolean
  onCerrar: () => void
  /** Lo que se lee solo en la página: lo de atrás queda inerte y, si cambia, se lee desde aquí. */
  anuncios?: readonly string[]
  children: ReactNode
}

const NINGUNO: readonly string[] = []

/** El detrás en pantallas angostas. Mientras baja sigue mostrando lo último que tuvo abierta. */
export function HojaDetras({ abierta, onCerrar, anuncios, children }: Props) {
  const montada = useSalida(abierta, SALIDA_MS.hoja)
  const [vistos, setVistos] = useState(children)
  if (abierta && vistos !== children) setVistos(children)
  return (
    montada && (
      <Dialogo abierta={abierta} onCerrar={onCerrar} anuncios={anuncios}>
        {abierta ? children : vistos}
      </Dialogo>
    )
  )
}

/** Modal del navegador: él retiene el foco, bloquea lo de atrás y devuelve el foco al cerrarse. */
function Dialogo({ abierta, onCerrar, anuncios = NINGUNO, children }: Props) {
  // Lo que ya estaba al abrirla se leyó en la página.
  const [leidos] = useState(anuncios)
  const dialogo = useRef<HTMLDialogElement>(null)
  const desdeVelo = useRef(false)

  useLayoutEffect(() => {
    if (abierta && !dialogo.current!.open) dialogo.current!.showModal()
  }, [abierta])
  // Quitarlo sin cerrarlo no devuelve el foco.
  useLayoutEffect(() => {
    const elemento = dialogo.current!
    return () => elemento.close()
  }, [])

  return (
    <dialog
      ref={dialogo}
      className={abierta ? estilos.hoja : `${estilos.hoja} ${estilos.baja}`}
      aria-label={TEXTOS.detras.panel}
      onCancel={(evento) => {
        evento.preventDefault() // desaparecería sin bajar
        onCerrar()
      }}
      // El navegador a veces cierra sin pedir permiso. Si ya se quitó de la página, no es un cierre.
      onClose={({ currentTarget }) => {
        if (currentTarget.isConnected && !currentTarget.open) onCerrar()
      }}
      // Escape cierra la hoja, no el paso abierto del diagrama: su contenido no cambia mientras baja.
      onKeyDownCapture={(evento) => {
        if (evento.key === 'Escape') evento.stopPropagation()
      }}
      // El velo es parte del diálogo; un texto que se selecciona y se suelta en él no lo toca.
      onPointerDown={({ target, currentTarget }) => {
        desdeVelo.current = target === currentTarget
      }}
      onClick={({ target, currentTarget }) => {
        if (target === currentTarget && desdeVelo.current) onCerrar()
      }}
    >
      <div className={estilos.barra}>
        <BotonTexto onClick={onCerrar}>{TEXTOS.detras.cerrar}</BotonTexto>
      </div>
      <div className={estilos.contenido}>{children}</div>
      {anuncios.map((anuncio, i) => (
        <SoloLector key={i} anuncia>
          {anuncio === leidos[i] ? '' : anuncio}
        </SoloLector>
      ))}
    </dialog>
  )
}
