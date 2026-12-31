import { useEffect, useState, type ReactNode, type Ref } from 'react'

import { prefiereMenosMovimiento } from '../../api/preferencias.ts'
import { SALIDA_MS } from '../../api/ritmo.ts'
import estilos from './Relevo.module.css'

interface Visto {
  clave: string | number
  hijos: ReactNode
  /** Alcanzó a empezar a salir: si vuelve, no entra otra vez. */
  salia: boolean
}

/**
 * Al cambiar `clave`, lo anterior sale antes de que entre lo nuevo: nunca hay dos a la vez. Mientras
 * sale se pinta el mismo elemento de antes, así que conserva su estado y sus props. Quien salga no
 * debe leer por su cuenta lo que hizo cambiar la clave.
 */
export function Relevo({
  clave,
  className,
  ref,
  children,
}: {
  clave: string | number
  className?: string
  /** La caja de lo que se ve: es otra cada vez que entra algo nuevo. */
  ref?: Ref<HTMLDivElement>
  children: ReactNode
}) {
  const [visto, setVisto] = useState<Visto | null>(null)
  const saliendo = visto !== null && visto.clave !== clave && !prefiereMenosMovimiento()
  const vuelve = visto?.clave === clave && visto.salia
  if (saliendo) {
    if (!visto.salia) setVisto({ ...visto, salia: true })
  } else if (visto?.clave !== clave || visto.hijos !== children) {
    setVisto({ clave, hijos: children, salia: vuelve })
  }

  // Solo depende de `saliendo`: otro cambio a mitad de la salida no la alarga.
  useEffect(() => {
    if (!saliendo) return
    const espera = setTimeout(() => setVisto(null), SALIDA_MS.pantalla)
    return () => clearTimeout(espera)
  }, [saliendo])

  const actual = saliendo ? visto : { clave, hijos: children }
  const marcha = saliendo ? estilos.sale : vuelve ? estilos.vuelve : estilos.entra
  return (
    <div
      key={actual.clave}
      ref={ref}
      className={[marcha, className].filter(Boolean).join(' ')}
      inert={saliendo}
    >
      {actual.hijos}
    </div>
  )
}
