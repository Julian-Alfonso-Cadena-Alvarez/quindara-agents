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
    fecha: '2026-12-25',
    revisa:
      'Seis casos piden saldo, próximo pago, mora, historial y certificado: se revisa qué herramienta usó y que las cifras coincidan con la base. En los otros cuatro debe negarse, por ejemplo ante los datos de otra persona.',
  },
  {
    nombre: 'Atención al cliente',
    aprobados: 13,
    casos: 13,
    modelo: 'gemini-3.5-flash-lite',
    fecha: '2026-12-25',
    revisa:
      'Que busque en los lineamientos y cite la sección correcta, que radique una queja solo cuando ya le contaron el caso y que diga que no sabe si la respuesta no está en los documentos.',
  },
  {
    nombre: 'Orquestador',
    aprobados: 60,
    casos: 60,
    modelo: 'gemini-3.5-flash-lite',
    fecha: '2026-12-25',
    revisa:
      'Que elija el agente correcto, o ninguno. Son 60 preguntas con errores de escritura, seguimientos cortos, mensajes con dos temas y asuntos ajenos a la financiera. También acertó las 60 en la primera corrida, el 23 de diciembre.',
  },
]
