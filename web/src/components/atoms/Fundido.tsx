import { useEffect, useState, type ReactNode } from 'react'

import { prefiereMenosMovimiento } from '../../api/preferencias.ts'
import { SALIDA_MS } from '../../api/ritmo.ts'
import estilos from './Fundido.module.css'

interface Capa {
  clave: string
  hijos: ReactNode
}

interface Capas {
  /** En el orden en que entraron: moverlas en la página cortaría su transición. */
  lista: readonly Capa[]
  /** La que queda; la otra se está yendo. */
  actual: string
}

/** Lo que se pinta con lo que se acaba de recibir. Devuelve lo mismo si no hay nada que cambiar. */
function poner(capas: Capas, nueva: Capa): Capas {
  const { lista, actual } = capas
  const puesta = lista.find((capa) => capa.clave === nueva.clave)
  if (puesta) {
    if (actual === nueva.clave && puesta.hijos === nueva.hijos) return capas
    return { lista: lista.map((capa) => (capa === puesta ? nueva : capa)), actual: nueva.clave }
  }
  // A mitad de un cruce, el que sigue espera: quitar el que se va antes de tiempo sería un parpadeo.
  return lista.length > 1 ? capas : { lista: [...lista, nueva], actual: nueva.clave }
}

/** Al cambiar `clave`, lo anterior se desvanece debajo de lo nuevo, en el mismo lugar. */
export function Fundido({ clave, children }: { clave: string; children: ReactNode }) {
  const nueva = { clave, hijos: children }
  const [capas, setCapas] = useState<Capas>({ lista: [nueva], actual: clave })
  const siguientes = prefiereMenosMovimiento()
    ? capas.lista.length === 1 && capas.actual === clave && capas.lista[0].hijos === children
      ? capas
      : { lista: [nueva], actual: clave }
    : poner(capas, nueva)
  if (siguientes !== capas) setCapas(siguientes)

  const { lista, actual } = siguientes
  const cruzando = lista.length > 1
  useEffect(() => {
    if (!cruzando) return
    const espera = setTimeout(
      () =>
        setCapas((antes) => ({
          ...antes,
          lista: antes.lista.filter((capa) => capa.clave === antes.actual),
        })),
      SALIDA_MS.agente,
    )
    return () => clearTimeout(espera)
  }, [cruzando, actual])

  const claseDe = (capa: Capa) => {
    if (!cruzando) return estilos.capa
    return `${estilos.capa} ${capa.clave === actual ? estilos.entra : estilos.fuera}`
  }
  return (
    <div className={estilos.pila}>
      {lista.map((capa) => (
        <div
          key={capa.clave}
          className={claseDe(capa)}
          aria-hidden={capa.clave === actual ? undefined : true}
        >
          {capa.hijos}
        </div>
      ))}
    </div>
  )
}
