import { useEffect, useState } from 'react'

import { entrarConCodigo, prepararApi, type Acceso, type ModoApi } from '../../api/acceso.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { Boton } from '../atoms/Boton.tsx'
import { Esperando } from '../atoms/Esperando.tsx'
import { Aviso } from '../molecules/Aviso.tsx'
import { FormularioAcceso } from '../molecules/FormularioAcceso.tsx'
import { HojaMensaje } from '../templates/HojaMensaje.tsx'

interface Props {
  apiUrl: string
  onEntrar: (acceso: Acceso) => void
}

const textos = TEXTOS.entrada

/** Antes de chatear: despierta la API, explica que es una demo y pide el código. */
export function EntradaEnVivo({ apiUrl, onEntrar }: Props) {
  const [modo, setModo] = useState<ModoApi | 'despertando' | 'sin_respuesta'>('despertando')
  const [intento, setIntento] = useState(0)
  const [revisando, setRevisando] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let vigente = true
    void prepararApi(apiUrl).then((respuesta) => {
      if (!vigente) return
      if (respuesta === 'local') onEntrar({ codigo: null, restantes: null })
      else setModo(respuesta ?? 'sin_respuesta')
    })
    return () => {
      vigente = false
    }
  }, [apiUrl, intento, onEntrar])

  const entrar = async (codigo: string) => {
    setRevisando(true)
    setError('')
    const resultado = await entrarConCodigo(apiUrl, codigo)
    setRevisando(false)
    if (resultado === null) setError(textos.sinConexion)
    else if (typeof resultado === 'string') setError(TEXTOS.sinCupo.motivos[resultado])
    else onEntrar(resultado)
  }

  return (
    <HojaMensaje>
      {(modo === 'despertando' || modo === 'local') && <Esperando texto={textos.despertando} />}
      {modo === 'sin_respuesta' && (
        <Aviso
          urgente
          titulo={textos.sinRespuesta}
          accion={
            <Boton
              onClick={() => {
                setModo('despertando')
                setIntento(intento + 1)
              }}
            >
              {textos.reintentar}
            </Boton>
          }
        >
          {TEXTOS.sinCupo.volver}
        </Aviso>
      )}
      {modo === 'off' && (
        <Aviso urgente titulo={TEXTOS.sinCupo.titulo}>
          {TEXTOS.sinCupo.motivos.apagado} {TEXTOS.sinCupo.volver}
        </Aviso>
      )}
      {modo === 'on' && (
        <FormularioAcceso
          revisando={revisando}
          error={error}
          onEntrar={(codigo) => void entrar(codigo)}
        />
      )}
    </HojaMensaje>
  )
}
