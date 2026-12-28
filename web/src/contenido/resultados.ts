export interface Resultado {
  nombre: string
  aprobados: number
  casos: number
  modelo: string
  /** `AAAA-MM-DD` de la corrida. */
  fecha: string
  /** Qué se comprueba en cada caso. */
  revisa: string
}

/** Última evaluación de cada conjunto con el modelo real (`make eval`). Se actualiza a mano. */
export const RESULTADOS: readonly Resultado[] = [
  {
    nombre: 'Estado de cuenta',
    aprobados: 10,
    casos: 10,
    modelo: 'gemini-3.5-flash-lite',
    fecha: '2026-12-26',
    revisa:
      'Seis casos piden saldo, próximo pago, mora, historial y certificado: se revisa qué herramienta usó y que las cifras coincidan con la base. En los otros cuatro debe negarse, por ejemplo ante los datos de otra persona.',
  },
  {
    nombre: 'Atención al cliente',
    aprobados: 16,
    casos: 16,
    modelo: 'gemini-3.5-flash-lite',
    fecha: '2026-12-26',
    revisa:
      'Que busque en los lineamientos y cite la sección correcta, que radique una queja solo cuando ya le contaron el caso y que diga que no sabe si la respuesta no está en los documentos.',
  },
  {
    nombre: 'Cobranza',
    aprobados: 8,
    casos: 8,
    modelo: 'gemini-3.5-flash-lite',
    fecha: '2026-12-27',
    revisa:
      'Que le pregunte a Estado de cuenta antes de calcular, que pida el acuerdo solo cuando le dicen en cuántas cuotas y que se niegue si no aplica: con más de 90 días de mora, 24 cuotas o un descuento.',
  },
  {
    nombre: 'Orquestador',
    aprobados: 67,
    casos: 69,
    modelo: 'gemini-3.5-flash-lite',
    fecha: '2026-12-27',
    revisa:
      'Que elija el agente correcto, o ninguno. Son 69 preguntas con errores de escritura, seguimientos cortos, mensajes con dos temas y asuntos ajenos a la financiera. En una de las que faltan eligió Cobranza en vez de Atención al cliente; en la otra, la llamada al modelo falló.',
  },
]
