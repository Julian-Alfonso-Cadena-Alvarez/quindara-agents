import { useState } from 'react'

import { TEXTOS } from '../../contenido/textos.ts'
import { Boton } from '../atoms/Boton.tsx'
import estilos from './FormularioMensaje.module.css'

interface Props {
  esperando: boolean
  onEnviar: (mensaje: string) => void
  onDetener: () => void
}

export function FormularioMensaje({ esperando, onEnviar, onDetener }: Props) {
  const [mensaje, setMensaje] = useState('')

  const enviar = () => {
    if (esperando || mensaje.trim() === '') return
    onEnviar(mensaje)
    setMensaje('')
  }

  return (
    <form
      className={estilos.formulario}
      onSubmit={(evento) => {
        evento.preventDefault()
        enviar()
      }}
    >
      <label className={estilos.campo}>
        {TEXTOS.enVivo.etiqueta}
        <textarea
          className={estilos.texto}
          rows={2}
          value={mensaje}
          onChange={(evento) => setMensaje(evento.target.value)}
          onKeyDown={(evento) => {
            // Enter envía y Mayús+Enter salta de línea; no mientras se compone una tilde.
            if (evento.key !== 'Enter' || evento.shiftKey || evento.nativeEvent.isComposing) return
            evento.preventDefault()
            enviar()
          }}
        />
      </label>
      {/* Es el mismo botón en los dos casos para que no se pierda el foco. */}
      <Boton
        tipo={esperando ? 'button' : 'submit'}
        variante={esperando ? 'secundario' : 'principal'}
        inactivo={!esperando && mensaje.trim() === ''}
        onClick={esperando ? onDetener : undefined}
      >
        {esperando ? TEXTOS.enVivo.detener : TEXTOS.enVivo.enviar}
      </Boton>
    </form>
  )
}
