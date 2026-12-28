/** Herramientas de cada agente. Las mismas de `src/quindara/agents/<agente>/tools.py`. */
const POR_AGENTE: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  estado_cuenta: {
    consultar_creditos: 'Consultar créditos',
    proximo_pago: 'Próximo pago',
    consultar_pagos: 'Historial de pagos',
    generar_certificado_pdf: 'Certificado PDF',
  },
  atencion_cliente: {
    buscar_politicas: 'Lineamientos',
    crear_pqrs: 'Radicar PQRS',
  },
  cobranza: {
    consultar_mora: 'Consultar mora',
    simular_acuerdo: 'Simular acuerdo',
    proponer_acuerdo: 'Pedir acuerdo',
  },
}

const NOMBRES = new Map(Object.values(POR_AGENTE).flatMap((nombres) => Object.entries(nombres)))

/** Códigos de las herramientas de un agente; vacío si la página no lo conoce. */
export function herramientasDe(agente: string): readonly string[] {
  return Object.hasOwn(POR_AGENTE, agente) ? Object.keys(POR_AGENTE[agente]) : []
}

/** Nombre legible; el de una desconocida sale de su código. */
export function nombreHerramienta(codigo: string): string {
  const legible = codigo.replaceAll('_', ' ').trim() || codigo
  return NOMBRES.get(codigo) ?? legible.charAt(0).toUpperCase() + legible.slice(1)
}
