import { useId, useState } from 'react'

import { TEXTOS } from '../../contenido/textos.ts'
import { Boton } from '../atoms/Boton.tsx'
import { PedirCodigo } from './PedirCodigo.tsx'
import estilos from './FormularioAcceso.module.css'

interface Props {
  revisando: boolean
  /** Por qué no se pudo entrar; vacío si no hay error. */
  error: string
  onEntrar: (codigo: string) => void
}

const textos = TEXTOS.entrada

export function FormularioAcceso({ revisando, error, onEntrar }: Props) {
  const id = useId()
  const [codigo, setCodigo] = useState('')
  const [acepta, setAcepta] = useState(false)
  const listo = acepta && codigo.trim() !== '' && !revisando

  return (
    <form
      className={estilos.formulario}
      onSubmit={(evento) => {
        evento.preventDefault()
        if (listo) onEntrar(codigo.trim())
      }}
    >
      <h2 className={estilos.titulo}>{textos.titulo}</h2>
      <ul className={estilos.avisos}>
        {textos.avisos.map((aviso) => (
          <li key={aviso}>{aviso}</li>
        ))}
      </ul>
      <label className={estilos.casilla}>
        <input
          type="checkbox"
          checked={acepta}
          onChange={(evento) => setAcepta(evento.target.checked)}
        />
        <span>{textos.confirmar}</span>
      </label>
      <div className={estilos.fila}>
        <label className={estilos.campo}>
          {textos.codigo}
          <input
            className={estilos.codigo}
            value={codigo}
            onChange={(evento) => setCodigo(evento.target.value)}
            placeholder="QND-XXXX-XXXX-XXXX"
            maxLength={100}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={error !== '' || undefined}
            aria-describedby={error ? id : undefined}
          />
        </label>
        <Boton tipo="submit" variante="principal" inactivo={!listo}>
          {revisando ? textos.revisando : textos.entrar}
        </Boton>
      </div>
      {error && (
        <p id={id} className={estilos.error} role="alert">
          {error}
        </p>
      )}
      <PedirCodigo />
    </form>
  )
}
