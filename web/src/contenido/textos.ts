import type { MotivoSinCupo } from '../api/eventos.ts'

/** Todos los textos de la página. Los mensajes de error técnicos están en `src/api`. */
export const TEXTOS = {
  marca: 'Quindara',
  titular: 'Mira qué consulta un agente de IA antes de responder',
  aclaracion:
    'Quindara es una financiera ficticia atendida por agentes de IA. Esto es una demo: la empresa no existe y todos los datos son sintéticos.',

  personajes: {
    titulo: 'Elige quién pregunta',
    sinGrabacion: 'Sin grabación todavía',
  },

  modo: { titulo: 'Tipo de conversación', grabada: 'Grabada', enVivo: 'En vivo (local)' },

  grabacion: {
    cargando: 'Cargando la conversación…',
    elegir: 'Conversación',
    grabada: 'Grabada el',
    modelo: 'Modelo',
    vaciaTitulo: 'Todavía no hay conversaciones grabadas',
    vacia:
      'Aquí se verá al agente responder, junto con cada herramienta que usó. Solo se publican conversaciones reales con el modelo, y la primera aún no se ha grabado.',
    personaTitulo: (nombre: string) => `${nombre} todavía no tiene una conversación grabada`,
    persona: 'Elige otro personaje para ver una conversación.',
    errorIndice: 'No se pudo cargar la lista de conversaciones',
    errorRed: 'No se pudo descargar la conversación',
    errorInvalida: 'Esta grabación no se puede mostrar',
    reintentar: 'Volver a intentar',
    certificado: 'El PDF no se puede descargar desde una grabación.',
  },

  controles: {
    titulo: 'Controles de la grabación',
    reproducir: 'Reproducir',
    pausar: 'Pausar',
    reiniciar: 'Reiniciar',
    final: 'Ir al final',
    velocidad: 'Velocidad',
    progreso: (vistos: number, total: number) => `Paso ${vistos} de ${total}`,
  },

  conversacion: {
    agenteActivo: 'Agente activo',
    sinAgente: 'Ninguno todavía',
    agente: 'Agente',
    trabajando: 'Preparando la respuesta…',
    herramientas: (pregunta: number) => `Qué hizo el agente en la pregunta ${pregunta}`,
    sinHerramientasAun: 'Todavía no ha usado herramientas.',
    sinHerramientas: 'Respondió sin usar herramientas.',
    sinArgumentos: 'Sin argumentos',
    argumentos: 'Argumentos',
    resultado: 'Resultado',
    sinResultado: 'Sin resultado',
    consulta: (de: string, a: string) => `${de} le preguntó a ${a}`,
    pendiente: (tipo: string, id: number) =>
      `Queda pendiente de aprobación por una persona: ${tipo}, número ${id}.`,
  },

  anuncios: {
    enCurso: 'La conversación grabada se está reproduciendo.',
    pausado: 'Reproducción en pausa.',
    terminado: 'Conversación completa.',
    esperando: 'Esperando la respuesta del agente.',
    respondio: (texto: string) => `El agente respondió: ${texto}`,
  },

  enVivo: {
    titulo: (nombre: string) => `Conversación en vivo como ${nombre}`,
    inicio: 'Pregunta por el saldo, la próxima cuota o los pagos.',
    etiqueta: 'Tu mensaje',
    enviar: 'Enviar mensaje',
    detener: 'Detener',
    nueva: 'Empezar otra conversación',
    cancelado: 'Detuviste la respuesta. Puedes enviar otro mensaje.',
    errorTitulo: 'El agente no pudo responder',
    apagadaTitulo: 'La API no responde',
    descargar: 'Descargar certificado',
    descargando: 'Descargando…',
  },

  sinCupo: {
    titulo: 'El chat en vivo no tiene cupo',
    volver: 'Mientras tanto, puedes ver las conversaciones grabadas.',
    motivos: {
      codigo_vencido: 'El código de acceso venció.',
      tope_diario: 'Se alcanzó el tope de uso de hoy.',
      proveedor: 'El proveedor del modelo no tiene cupo en este momento.',
    } satisfies Record<MotivoSinCupo, string>,
  },
} as const

const AGENTES: Readonly<Record<string, string>> = {
  atencion_cliente: 'Atención al cliente',
  estado_cuenta: 'Estado de cuenta',
  cobranza: 'Cobranza',
  talento_humano: 'Talento Humano',
  orquestador: 'Orquestador',
}

/** Nombre legible de un agente; uno desconocido se muestra sin guiones bajos. */
export function nombreAgente(codigo: string): string {
  return Object.hasOwn(AGENTES, codigo) ? AGENTES[codigo] : codigo.replaceAll('_', ' ')
}

const FORMATO_FECHA = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'America/Bogota',
})

export function formatearFecha(iso: string): string {
  return FORMATO_FECHA.format(new Date(iso))
}
