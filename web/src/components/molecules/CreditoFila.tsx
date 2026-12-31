import type { CreditoContexto } from '../../api/grabacion.ts'
import { enumerar, TEXTOS } from '../../contenido/textos.ts'
import { TiraCuotas } from '../atoms/TiraCuotas.tsx'
import estilos from './CreditoFila.module.css'

interface Props {
  credito: CreditoContexto
  /** Alguna herramienta lo leyó para esta respuesta, y la persona tiene otros. */
  consultado: boolean
}

const textos = TEXTOS.ficha

/** Un crédito con su saldo y sus cuotas. */
export function CreditoFila({ credito, consultado }: Props) {
  const { cuotas_pagadas: pagadas, cuotas_vencidas: vencidas } = credito
  const porVencer = credito.cuotas_por_vencer
  const partes = [
    ...(pagadas > 0 ? [textos.pagadas(pagadas)] : []),
    ...(vencidas > 0 ? [textos.vencidas(vencidas)] : []),
    ...(porVencer > 0 ? [textos.porVencer(porVencer)] : []),
  ]
  return (
    <div className={estilos.credito}>
      <p className={estilos.nombre}>{textos.credito(credito.producto, credito.credito_id)}</p>
      <p className={estilos.saldo}>
        {textos.saldo} <strong className={estilos.cifra}>{credito.saldo}</strong>
      </p>
      <TiraCuotas pagadas={pagadas} vencidas={vencidas} porVencer={porVencer} />
      <p className={estilos.cuotas}>
        {textos.cuotas(pagadas + vencidas + porVencer)}: {enumerar(partes)}
      </p>
      {consultado && <p className={estilos.consultado}>{textos.consultado}</p>}
    </div>
  )
}
