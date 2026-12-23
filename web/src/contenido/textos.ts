import type { MotivoSinCupo } from '../api/eventos.ts'
import type { EstadoPaso } from '../api/recorrido.ts'

/** Todos los textos de la página. Los mensajes de error técnicos están en `src/api`. */
export const TEXTOS = {
  titular: 'Mira qué consulta un agente de IA antes de responder',
  aclaracion: 'Demo de Quindara, una financiera ficticia. Todos los datos son sintéticos.',

  personajes: {
    titulo: 'Elige quién pregunta',
    unico: 'Pregunta',
    resumen: (nombre: string, situacion: string) => `${nombre} · ${situacion}`,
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
    avance: 'Avance de la grabación',
    progreso: (vistos: number, total: number) => `Paso ${vistos} de ${total}`,
  },

  conversacion: {
    agente: 'Agente',
    trabajando: 'Preparando la respuesta…',
    pendiente: (tipo: string, id: number) =>
      `Queda pendiente de aprobación por una persona: ${tipo}, número ${id}.`,
  },

  recorrido: {
    titulo: (pregunta: number) => `Recorrido de la pregunta ${pregunta}`,
    elegir: 'Ver el recorrido de',
    opcion: (pregunta: number) => `Pregunta ${pregunta}`,
    vacio: 'Aquí verás, paso a paso, qué hace el agente con cada pregunta.',
    ayuda: 'Toca un paso para ver su detalle.',
    usadas: 'Herramientas y consultas, en orden',
    libres: 'Herramientas sin usar',

    pregunta: (nombre: string) => `Pregunta de ${nombre}`,
    filtro: 'Filtro de entrada',
    filtroNota: 'revisa la pregunta',
    agente: (nombre: string) => `Agente ${nombre}`,
    agenteNota: 'a cargo de la pregunta',
    agentePendiente: 'Agente',
    consulta: (agente: string) => `Consulta a ${agente}`,
    respuesta: 'Respuesta',
    respuestaNota: 'un filtro revisa el texto del modelo',
    sinCupo: 'Sin respuesta',
    sinCupoNota: 'no hay cupo',
    sinUsar: 'sin usar',
    sinUsarAun: 'sin usar todavía',
    sinDato: 'sin registro',

    /** Solo para lectores de pantalla. */
    estados: {
      hecho: 'hecho',
      en_curso: 'sin terminar',
      pendiente: 'todavía no ocurre',
      sin_dato: 'sin registro en esta pregunta',
    } satisfies Record<EstadoPaso, string>,

    // Los eventos no dicen si un filtro detuvo algo: estos textos solo cuentan qué hace siempre.
    detalleFiltro:
      'Un filtro de reglas revisa cada pregunta antes de enviarla al modelo. Si la detiene, sale un mensaje fijo. Esta página no recibe el resultado de esa revisión.',
    detalleAgente: 'Puede usar sus herramientas antes de responder.',
    detalleRespuesta:
      'Otro filtro revisa lo que escribe el modelo antes de mostrarlo. Si lo detiene, sale un mensaje fijo. Esta página no recibe el resultado de esa revisión.',
    detalleSinCupo: 'El turno terminó sin respuesta del agente.',
    detalleSinDato: 'Esta pregunta terminó sin registro de este paso.',
    detalleLibre: 'El agente no la usó en esta pregunta.',
    detalleLibreAun: 'El agente no la ha usado en esta pregunta.',

    tecnico: 'Nombre técnico',
    quien: 'Agente',
    de: 'Consulta de',
    preguntaConsulta: 'Pregunta',
    argumentos: 'Argumentos',
    sinArgumentos: 'Sin argumentos',
    resultado: 'Resultado',
    sinResultado: 'Sin resultado',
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
