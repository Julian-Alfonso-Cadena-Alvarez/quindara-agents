import type { Contexto, CreditoContexto } from '../../api/grabacion.ts'
import { formatearDia, TEXTOS } from '../../contenido/textos.ts'
import { TiraCuotas } from '../atoms/TiraCuotas.tsx'
import { DatosFicha } from '../molecules/DatosFicha.tsx'
import estilos from './FichaPersona.module.css'

interface Props {
  nombre: string
  contexto: Contexto
  /** La conversación se pausa para que no mueva la página mientras se lee la ficha. */
  onAbrir?: () => void
}

const textos = TEXTOS.ficha

/** Lo que hay en la base sobre quien pregunta. Empieza plegada para no alejar el chat. */
export function FichaPersona({ nombre, contexto, onAbrir }: Props) {
  const { creditos, dias_mora: diasMora, ultimos_pagos: pagos } = contexto
  return (
    <details
      className={estilos.ficha}
      onToggle={(evento) => {
        if (evento.currentTarget.open) onAbrir?.()
      }}
    >
      <summary className={estilos.resumen}>
        <span className={estilos.nombre}>{nombre}</span>{' '}
        <span>{textos.creditos(creditos.length)}</span>{' '}
        <span>
          {textos.saldoTotal} <strong className={estilos.cifra}>{contexto.saldo_total}</strong>
        </span>{' '}
        {diasMora > 0 ? (
          <span className={estilos.mora}>
            <strong className={estilos.cifra}>{textos.mora(diasMora)}</strong>,{' '}
            {textos.vencido(contexto.valor_vencido_total)}
          </span>
        ) : (
          <strong className={estilos.cifra}>{textos.alDia}</strong>
        )}{' '}
        <span className={estilos.abrir}>{textos.abrir}</span>
      </summary>
      <div className={estilos.detalle}>
        <p className={estilos.nota}>
          {textos.fecha}{' '}
          <time dateTime={contexto.fecha_datos}>{formatearDia(contexto.fecha_datos)}</time>.{' '}
          {textos.aclaracion}
        </p>
        <div className={estilos.columnas}>
          {creditos.map((credito) => (
            <Credito key={credito.credito_id} credito={credito} />
          ))}
          <section>
            <h3 className={estilos.titulo}>{textos.pagos}</h3>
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
          </section>
        </div>
      </div>
    </details>
  )
}

function Credito({ credito: c }: { credito: CreditoContexto }) {
  const cuotas = [textos.pagadas(c.cuotas_pagadas), textos.vencidas(c.cuotas_vencidas)]
  const proxima = c.proxima_cuota
  return (
    <section className={estilos.credito}>
      <h3 className={estilos.titulo}>
        {textos.credito(c.producto, c.credito_id)} ({textos.estados[c.estado]})
      </h3>
      <TiraCuotas
        pagadas={c.cuotas_pagadas}
        vencidas={c.cuotas_vencidas}
        porVencer={c.cuotas_por_vencer}
      />
      <DatosFicha
        datos={[
          [textos.cuotas, `${cuotas.join(', ')} y ${textos.porVencer(c.cuotas_por_vencer)}`],
          [textos.saldo, c.saldo],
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
    </section>
  )
}
