import { useId } from 'react'

import type { Contexto } from '../../api/grabacion.ts'
import { enlaceDemo } from '../../api/rutas.ts'
import { CLIENTES, type Producto } from '../../contenido/clientes.ts'
import { INICIO } from '../../contenido/inicio.ts'
import type { Personaje } from '../../contenido/personajes.ts'
import { situacionDe } from '../../contenido/textos.ts'
import { Avatar } from '../atoms/Avatar.tsx'
import { Esperando } from '../atoms/Esperando.tsx'
import { CreditoFila } from '../molecules/CreditoFila.tsx'
import estilos from './TarjetaCliente.module.css'

interface Props {
  personaje: Personaje
  /** `undefined`: todavía carga y reserva el espacio. `null`: no se pudo leer. */
  contexto: Contexto | null | undefined
}

type DatosCifras = Pick<Contexto, 'saldo_total' | 'valor_vencido_total' | 'creditos'>

const textos = INICIO.clientes

/** Un renglón en blanco: guarda el lugar de la situación mientras carga. */
const RENGLON = '\u00a0'

/** Quién es un cliente, cómo están sus créditos y qué se ve en su conversación grabada. */
export function TarjetaCliente({ personaje, contexto }: Props) {
  const idNombre = useId()
  const cliente = CLIENTES.find((c) => c.personaId === personaje.personaId)
  if (cliente === undefined) return null
  const { personaId, nombre, nombreCorto } = personaje
  const { acuerdo, productos, vasAVer } = cliente
  return (
    <article className={estilos.tarjeta} aria-labelledby={idNombre}>
      <div className={estilos.quien}>
        <Avatar quien="cliente" tamano="l" />
        <div>
          <h3 id={idNombre} className={estilos.nombre}>
            {nombre}
          </h3>
          {contexto === undefined && (
            <p className={estilos.situacion} aria-hidden="true">
              {RENGLON}
            </p>
          )}
          {contexto && (
            <p className={contexto.dias_mora > 0 ? estilos.mora : estilos.situacion}>
              {situacionDe(contexto.dias_mora)}
            </p>
          )}
        </div>
      </div>
      <div className={estilos.cifras}>
        {contexto === null && <p className={estilos.aviso}>{textos.sinCifras}</p>}
        {contexto === undefined && (
          <>
            <div className={estilos.cargando}>
              <Esperando texto={textos.cargando} />
            </div>
            <div className={estilos.reserva} aria-hidden="true">
              <Cifras datos={muestra(productos, acuerdo !== null)} acuerdo={acuerdo} />
            </div>
          </>
        )}
        {contexto && <Cifras datos={contexto} acuerdo={acuerdo} />}
      </div>
      <div className={estilos.vasAVer}>
        <h4 className={estilos.subtitulo}>{textos.vasAVer}</h4>
        <ul className={estilos.lista}>
          {vasAVer.map(({ texto, pregunta, enlazar }) => (
            <li key={texto}>
              {enlazar ? (
                <a className={estilos.pregunta} href={enlaceDemo(personaId, pregunta)}>
                  {texto}
                </a>
              ) : (
                texto
              )}
            </li>
          ))}
        </ul>
      </div>
      <p className={estilos.pie}>
        <a className={estilos.ver} href={enlaceDemo(personaId)}>
          {textos.ver(nombreCorto)}
        </a>
      </p>
    </article>
  )
}

function Cifras({ datos, acuerdo }: { datos: DatosCifras; acuerdo: string | null }) {
  const { creditos } = datos
  const cuantos = textos.creditos(creditos.length)
  const enMora = creditos.some((c) => c.cuotas_vencidas > 0)
  const [antes, despues] = enMora ? textos.enMora(cuantos) : textos.alDia(cuantos)
  return (
    <>
      <p>
        {antes}{' '}
        <strong className={estilos.cifra}>
          {enMora ? datos.valor_vencido_total : datos.saldo_total}
        </strong>{' '}
        {despues}
        {acuerdo && ` ${acuerdo}`}
      </p>
      <ul className={estilos.creditos}>
        {creditos.map((credito) => (
          <li key={credito.credito_id}>
            <CreditoFila credito={credito} consultado={false} />
          </li>
        ))}
      </ul>
    </>
  )
}

/**
 * Cuotas de relleno: pagadas, vencidas y por vencer. No copian las de nadie; solo ocupan los mismos
 * renglones, y por eso cambian con el producto, cuyo nombre y situación ya deciden dónde parte.
 */
const RELLENO = {
  'Crédito de consumo': { alDia: [12, 0, 20], mora: [2, 2, 2] },
  'Crédito de libre inversión': { alDia: [3, 0, 21], mora: [2, 3, 20] },
} as const satisfies Record<Producto, unknown>

/** Un texto del mismo largo, que nunca se ve: así las cifras llegan sin mover lo que sigue. */
function muestra(productos: readonly Producto[], enMora: boolean): DatosCifras {
  const credito = {
    estado: 'al_dia',
    monto: '',
    tasa: '',
    plazo_meses: 0,
    saldo: '$ 2.345.678',
    valor_vencido: '',
    vencida_desde: null,
    dias_mora: 0,
    proxima_cuota: null,
  } as const
  return {
    saldo_total: '$ 20.000.000',
    valor_vencido_total: '$ 1.234.567',
    creditos: productos.map((producto, i) => {
      const [pagadas, vencidas, porVencer] = RELLENO[producto][enMora ? 'mora' : 'alDia']
      return {
        ...credito,
        producto,
        credito_id: i,
        cuotas_pagadas: pagadas,
        cuotas_vencidas: vencidas,
        cuotas_por_vencer: porVencer,
      }
    }),
  }
}
