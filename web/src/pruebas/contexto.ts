import type { Contexto } from '../api/grabacion.ts'

/** Ficha con un crédito en mora y otro ya pagado: cifras de prueba. */
export const contexto: Contexto = {
  fecha_datos: '2026-01-01',
  saldo_total: '$ 700.000',
  valor_vencido_total: '$ 200.000',
  dias_mora: 31,
  creditos: [
    {
      credito_id: 7,
      producto: 'Crédito de consumo',
      estado: 'en_mora',
      monto: '$ 1.000.000',
      tasa: '20,00 % EA',
      plazo_meses: 12,
      cuotas_pagadas: 5,
      cuotas_vencidas: 2,
      cuotas_por_vencer: 5,
      saldo: '$ 700.000',
      valor_vencido: '$ 200.000',
      vencida_desde: '2025-12-01',
      dias_mora: 31,
      proxima_cuota: { numero: 8, vence: '2026-01-31', valor: '$ 100.000' },
    },
    {
      credito_id: 8,
      producto: 'Crédito de libre inversión',
      estado: 'cancelado',
      monto: '$ 500.000',
      tasa: '21,00 % EA',
      plazo_meses: 1,
      cuotas_pagadas: 1,
      cuotas_vencidas: 0,
      cuotas_por_vencer: 0,
      saldo: '$ 0',
      valor_vencido: '$ 0',
      vencida_desde: null,
      dias_mora: 0,
      proxima_cuota: null,
    },
  ],
  ultimos_pagos: [{ credito_id: 7, fecha: '2025-10-01', valor: '$ 100.000', canal: 'PSE' }],
}
