import { useEffect, useState, type ReactNode, type Ref } from 'react'

import { prefiereMenosMovimiento } from '../../api/preferencias.ts'
import { SALIDA_MS } from '../../api/ritmo.ts'
import estilos from './Relevo.module.css'

interface Visto {
  clave: string | number
  hijos: ReactNode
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
  if (!saliendo && (visto?.clave !== clave || visto.hijos !== children)) {
    setVisto({ clave, hijos: children })
  }

  // Solo depende de `saliendo`: otro cambio a mitad de la salida no la alarga.
  useEffect(() => {
    if (!saliendo) return
    const espera = setTimeout(() => setVisto(null), SALIDA_MS.pantalla)
    return () => clearTimeout(espera)
  }, [saliendo])

  const actual = saliendo ? visto : { clave, hijos: children }
  return (
    <div
      key={actual.clave}
      ref={ref}
      className={[saliendo ? estilos.sale : estilos.entra, className].filter(Boolean).join(' ')}
      inert={saliendo}
    >
      {actual.hijos}
    </div>
  )
}
