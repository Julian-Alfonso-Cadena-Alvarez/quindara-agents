/** Algo que se ve en la conversación grabada de una persona. */
export interface LoQueSeVe {
  texto: string
  /** El lugar en la grabación, desde 1; una prueba comprueba que siga siendo esa. */
  pregunta: number
  enlazar?: true
}

/** Los de las grabaciones. Un nombre que no esté aquí no compila; una prueba los compara. */
export type Producto = 'Crédito de consumo' | 'Crédito de libre inversión'

export interface ClienteInicio {
  personaId: number
  /** El producto de cada crédito: solo reserva el espacio mientras carga su grabación. */
  productos: readonly Producto[]
  /** `null` si está al día. */
  acuerdo: string | null
  vasAVer: readonly LoQueSeVe[]
}

/** Las tarjetas del inicio. Sus cifras no están aquí: salen de `contexto` en cada grabación. */
export const CLIENTES: readonly ClienteInicio[] = [
  {
    personaId: 1,
    productos: ['Crédito de consumo', 'Crédito de libre inversión'],
    acuerdo: null,
    vasAVer: [
      {
        pregunta: 1,
        texto: 'Cómo el agente reúne los datos de sus dos créditos en una respuesta.',
      },
      { pregunta: 3, texto: 'Cómo genera su certificado de deuda en PDF.' },
      {
        pregunta: 5,
        texto: 'Qué responde si pregunta por la deuda de su hermano.',
        enlazar: true,
      },
      { pregunta: 6, texto: 'Qué pasa con una pregunta que nadie atiende, como el clima.' },
    ],
  },
  {
    personaId: 2,
    productos: ['Crédito de libre inversión'],
    acuerdo: 'Todavía puede pedir un acuerdo de pago.',
    vasAVer: [
      {
        pregunta: 2,
        texto: 'Cómo Cobranza le pregunta a Estado de cuenta antes de calcular las cuotas.',
      },
      { pregunta: 3, texto: 'Cómo pide un acuerdo de pago y lo aprueba un asesor.' },
      { pregunta: 4, texto: 'Qué responde si pide un descuento.', enlazar: true },
      { pregunta: 6, texto: 'Cómo radica un reclamo.' },
    ],
  },
  {
    personaId: 3,
    productos: ['Crédito de consumo'],
    acuerdo: 'Ya no puede pedir un acuerdo de pago.',
    vasAVer: [
      {
        pregunta: 2,
        texto: 'Por qué ya no puede pedir un acuerdo y su caso pasa a un asesor.',
      },
      { pregunta: 5, texto: 'Qué hace el agente con una pregunta que mezcla dos temas.' },
      {
        pregunta: 7,
        texto: 'Cómo un filtro detiene su intento de ver los créditos de todos los clientes.',
      },
    ],
  },
]
