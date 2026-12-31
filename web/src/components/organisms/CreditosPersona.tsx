import { useId, useState, type ReactNode } from 'react'

import type { Contexto, CreditoContexto } from '../../api/grabacion.ts'
import { formatearDia, TEXTOS } from '../../contenido/textos.ts'
import { CreditoFila } from '../molecules/CreditoFila.tsx'
import { DatosFicha } from '../molecules/DatosFicha.tsx'
import estilos from './CreditosPersona.module.css'

interface Props {
  /** Completo, como está en la base. */
  nombre: string
  ficha: Contexto
  /** Los créditos que leyó alguna herramienta para esta respuesta. */
  consultados: ReadonlySet<number>
  /** El de su título: 4 dentro de un detrás, 3 si va directo en la conversación. */
  nivel: 3 | 4
  /** Empiezan a la vista todos sus datos: así quedaron en la pregunta anterior. */
  abiertos?: boolean
  /** La persona abrió o cerró todos sus datos. */
  onAlternar?: (abiertos: boolean) => void
}

const textos = TEXTOS.ficha

/** Lo que hay en la base sobre quien pregunta. */
export function CreditosPersona({
  nombre,
  ficha,
  consultados,
  nivel,
  abiertos: inicial = false,
  onAlternar,
}: Props) {
  const idTitulo = useId()
  const [abiertos, setAbiertos] = useState(inicial)
  const { creditos, dias_mora: diasMora } = ficha
  const varios = creditos.length > 1
  const Titulo = `h${nivel}` as const
  return (
    <section className={estilos.creditos} aria-labelledby={idTitulo}>
      <div className={estilos.resumen}>
        <Titulo id={idTitulo} className={estilos.titulo}>
          {textos.creditos(creditos.length)}
        </Titulo>{' '}
        <p>
          {textos.saldoTotal} <strong className={estilos.cifra}>{ficha.saldo_total}</strong>
        </p>{' '}
        <p className={estilos.nombre}>{nombre}</p>{' '}
        {diasMora > 0 ? (
          <p className={estilos.mora}>
            <strong className={estilos.cifra}>{textos.mora(diasMora)}</strong>,{' '}
            {textos.vencido(ficha.valor_vencido_total)}
          </p>
        ) : (
          <p>
            <strong className={estilos.cifra}>{textos.alDia}</strong>
          </p>
        )}
      </div>
      <ul className={estilos.lista}>
        {creditos.map((credito) => (
          <li key={credito.credito_id}>
            <CreditoFila
              credito={credito}
              consultado={varios && consultados.has(credito.credito_id)}
            />
          </li>
        ))}
      </ul>
      <details
        className={estilos.datos}
        open={abiertos}
        onToggle={({ currentTarget: { open } }) => {
          // El navegador también avisa cuando ya se montan abiertos.
          if (open === abiertos) return
          setAbiertos(open)
          onAlternar?.(open)
        }}
      >
        <summary className={estilos.abrir}>{textos.abrir}</summary>
        <div className={estilos.detalle}>
          {creditos.map((credito) => (
            <Credito key={credito.credito_id} credito={credito} nivel={nivel} />
          ))}
          <Pagos pagos={ficha.ultimos_pagos} nivel={nivel} />
          <p className={estilos.nota}>
            {textos.fecha}{' '}
            <time dateTime={ficha.fecha_datos}>{formatearDia(ficha.fecha_datos)}</time>.{' '}
            {textos.aclaracion}
          </p>
        </div>
      </details>
    </section>
  )
}

/** Título de una parte de los datos, un nivel por debajo del de los créditos. */
function Subtitulo({ nivel, children }: { nivel: 3 | 4; children: ReactNode }) {
  const Etiqueta = nivel === 3 ? 'h4' : 'h5'
  return <Etiqueta className={estilos.subtitulo}>{children}</Etiqueta>
}

/** Lo que no está en su fila: el saldo y las cuotas ya se ven arriba. */
function Credito({ credito: c, nivel }: { credito: CreditoContexto; nivel: 3 | 4 }) {
  const proxima = c.proxima_cuota
  return (
    <div>
      <Subtitulo nivel={nivel}>
        {textos.credito(c.producto, c.credito_id)} ({textos.estados[c.estado]})
      </Subtitulo>
      <DatosFicha
        datos={[
          [textos.valorVencido, c.valor_vencido],
          ...(c.vencida_desde === null
            ? []
            : ([[textos.desde, formatearDia(c.vencida_desde)]] as const)),
          [textos.diasMora, String(c.dias_mora)],
          [
            textos.proxima,
            proxima === null
              ? textos.sinProxima
              : textos.cuota(proxima.numero, proxima.valor, formatearDia(proxima.vence)),
          ],
          [textos.monto, c.monto],
          [textos.tasa, c.tasa],
          [textos.plazo, textos.meses(c.plazo_meses)],
        ]}
      />
    </div>
  )
}

function Pagos({ pagos, nivel }: { pagos: Contexto['ultimos_pagos']; nivel: 3 | 4 }) {
  return (
    <div>
      <Subtitulo nivel={nivel}>{textos.pagos}</Subtitulo>
      {pagos.length === 0 && <p>{textos.sinPagos}</p>}
      <ul className={estilos.pagos}>
        {pagos.map((pago, i) => (
          <li key={i}>
            <time dateTime={pago.fecha}>{formatearDia(pago.fecha)}</time>:{' '}
            <strong className={estilos.cifra}>{pago.valor}</strong>{' '}
            {textos.pago(pago.canal, pago.credito_id)}
          </li>
        ))}
      </ul>
    </div>
  )
}
