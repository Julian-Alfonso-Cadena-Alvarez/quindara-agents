import type { EstadoDecidido } from '../api/acuerdo.ts'
import type { MotivoSinCupo } from '../api/eventos.ts'
import type { EstadoCredito } from '../api/grabacion.ts'
import type { EstadoPaso } from '../api/recorrido.ts'
import type { SinGuardar } from '../api/turnos.ts'

/** Todos los textos de la página. Los mensajes de error técnicos están en `src/api`. */
export const TEXTOS = {
  marca: 'Quindara',
  menu: { titulo: 'Páginas', inicio: 'Inicio', demo: 'Demo', lineamientos: 'Lineamientos' },
  tituloDemo: 'Demo | Quindara',

  pie: {
    aclaracion: 'Esto es una demo: la empresa, las personas y sus datos son inventados.',
    demo: 'Ver la demo',
  },

  noExiste: {
    pagina: 'Página no encontrada | Quindara',
    titulo: 'Esta página no existe',
    texto: 'Revisa la dirección o vuelve al inicio.',
    volver: 'Ir al inicio',
  },

  titular: 'Mira qué consulta un agente de IA antes de responder',
  aclaracion: 'Financiera ficticia con datos sintéticos',

  lineamientos: {
    pagina: 'Lineamientos | Quindara',
    titulo: 'Las reglas con las que responde el agente',
    aviso:
      'Son reglas inventadas para esta demo: Quindara no existe y no da créditos.',
    origen:
      'El agente de Atención al cliente busca en estos mismos textos antes de responder y cita la sección que usó. Esta página se genera de los mismos archivos.',
    indice: 'Índice',
  },

  personajes: {
    titulo: 'Elige quién pregunta',
    unico: 'Pregunta',
    resumen: (nombre: string, situacion: string) => `${nombre} · ${situacion}`,
  },

  modo: { titulo: 'Tipo de conversación', grabada: 'Grabada', enVivo: 'En vivo' },

  grabacion: {
    cargando: 'Cargando la conversación…',
    elegir: 'Conversación',
    grabada: 'Grabada el',
    /** En el encabezado del chat; al comienzo del hilo va también la hora. */
    etiqueta: (fecha: string) => `Grabada el ${fecha}`,
    modelo: 'Modelo',
    archivo: 'Archivo original (JSON)',
    vaciaTitulo: 'Todavía no hay conversaciones grabadas',
    vacia:
      'Aquí se verá al agente responder, junto con cada herramienta que usó. Solo se publican conversaciones reales con el modelo, y la primera aún no se ha grabado.',
    errorIndice: 'No se pudo cargar la lista de conversaciones',
    errorRed: 'No se pudo descargar la conversación',
    errorInvalida: 'Esta grabación no se puede mostrar',
    reintentar: 'Volver a intentar',
    certificado: 'El PDF no se puede descargar desde una grabación.',
  },

  ficha: {
    creditos: (total: number) => (total === 1 ? 'Su crédito' : `Sus ${total} créditos`),
    consultado: 'Consultado para esta respuesta',
    saldoTotal: 'Saldo total',
    alDia: 'Al día',
    mora: (dias: number) => (dias === 1 ? '1 día de mora' : `${dias} días de mora`),
    vencido: (valor: string) => `${valor} vencidos`,
    abrir: 'Ver todos sus datos',
    fecha: 'Datos de la base al',
    aclaracion:
      'Es una persona ficticia. Las cifras las calculan las mismas funciones que usa el agente. El saldo suma las cuotas sin pagar, con sus intereses.',
    credito: (producto: string, numero: number) => `${producto}, número ${numero}`,
    estados: {
      al_dia: 'al día',
      en_mora: 'en mora',
      cancelado: 'pagado',
    } satisfies Record<EstadoCredito, string>,
    cuotas: (n: number) => (n === 1 ? '1 cuota' : `${n} cuotas`),
    pagadas: (n: number) => `${n} ${n === 1 ? 'pagada' : 'pagadas'}`,
    vencidas: (n: number) => `${n} ${n === 1 ? 'vencida' : 'vencidas'}`,
    porVencer: (n: number) => `${n} por vencer`,
    monto: 'Monto',
    tasa: 'Tasa',
    plazo: 'Plazo',
    meses: (n: number) => (n === 1 ? '1 mes' : `${n} meses`),
    saldo: 'Saldo',
    valorVencido: 'Valor vencido',
    desde: 'Vencido desde',
    diasMora: 'Días de mora',
    proxima: 'Próxima cuota',
    cuota: (numero: number, valor: string, fecha: string) =>
      `Número ${numero}, ${valor}, vence el ${fecha}`,
    sinProxima: 'No quedan cuotas por vencer',
    pagos: 'Últimos pagos',
    pago: (canal: string, credito: number) => `por ${canal}, crédito número ${credito}`,
    sinPagos: 'Todavía no hay pagos.',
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
    /** En el encabezado del chat. */
    estado: {
      espera: 'Preparando la respuesta…',
      elige: 'El orquestador elige quién atiende',
      filtro: 'Un filtro detuvo la pregunta',
      filtro_salida: 'Un filtro detuvo la respuesta',
      sin_respuesta: 'El agente no respondió',
      atiende: (agente: string) => `Atiende ${agente}`,
    },
    cambio: (agente: string) => `El orquestador pasó la conversación a ${agente}`,
    documento: (total: number) => (total === 1 ? 'Documento:' : 'Documentos:'),
    seccion: (titulo: string, seccion: string) => `${titulo}, «${seccion}»`,
    herramienta: (total: number) => (total === 1 ? 'Herramienta:' : 'Herramientas:'),
    /** La herramienta que usó un agente consultado. */
    deOtro: (herramienta: string, agente: string) => `${herramienta} (${agente})`,
    otraPestana: '(se abre en otra pestaña)',
    trabajando: 'Preparando la respuesta…',
    pendiente: (tipo: string, id: number) =>
      `Queda pendiente de aprobación por una persona: ${tipo}, número ${id}.`,
  },

  /** El panel de una respuesta: a un lado o, en pantallas angostas, en una hoja. */
  detras: {
    panel: 'El detrás de las respuestas',
    vacio: 'Aquí verás qué consultó el agente y qué pasó con cada pregunta.',
    titulo: 'El detrás de esta respuesta',
    ver: 'Ver el detrás de la respuesta',
    viendo: 'Estás viendo el detrás',
    cerrar: 'Cerrar',
    base: 'Lo que dice la base',
    basePendiente: 'Sale cuando el agente termine de responder.',
    sinHerramientas: 'No se usó ninguna herramienta para esta respuesta.',
    diagrama: 'Diagrama del recorrido',

    saldo: 'Saldo',
    proximoPago: 'Próximo pago',
    certificado: 'Certificado',
    mora: 'Mora',
    secciones: 'Lineamientos',
    lePregunto: (de: string, a: string) => `${de} le preguntó a ${a}`,
    pregunta: 'Pregunta',
    respuesta: 'Respuesta',
    decision: {
      aprobado: 'Un asesor lo aprobó.',
      rechazado: 'Un asesor lo rechazó.',
    } satisfies Record<EstadoDecidido, string>,
  },

  recorrido: {
    titulo: (pregunta: number) => `Recorrido de la pregunta ${pregunta}`,
    ayuda: 'Toca un paso para ver su detalle.',
    usadas: 'Herramientas y consultas, en orden',
    libres: 'Herramientas sin usar',

    pregunta: (nombre: string) => `Pregunta de ${nombre}`,
    filtro: 'Filtro de entrada',
    filtroNota: 'revisa la pregunta',
    filtroDetuvo: 'detuvo la pregunta',
    contexto: 'Contexto de la conversación',
    contextoSiguiente: 'Contexto para la siguiente',
    cuenta: (preguntas: number, tope: number) => `${preguntas} de ${tope} preguntas`,
    contextoVacio: 'Todavía no hay preguntas guardadas.',
    contextoPendiente: 'Se sabe cuando termine esta pregunta.',
    cortada: 'Esta pregunta no terminó.',
    seSuma: 'Se suma esta pregunta con su respuesta.',
    seSumaYSale: 'Se suma esta pregunta y sale la más antigua.',
    /** En una línea también en el teléfono: al terminar la pregunta, la caja no crece. */
    sinGuardar: {
      entrada: 'No se suma: el filtro de entrada la detuvo.',
      salida: 'No se suma: el filtro de salida detuvo el texto.',
      fallo: 'No se suma: algo falló y salió un texto fijo.',
      sin_cupo: 'No se suma: no hubo cupo para responderla.',
    } satisfies Record<SinGuardar, string>,
    orquestador: 'Orquestador',
    orquestadorNota: 'elige quién atiende',
    motivo: 'Motivo que dio el orquestador',
    ninguno: 'No eligió ningún agente',
    opciones: 'Agentes que podía elegir',
    elegido: 'elegido',
    noElegido: 'no elegido',
    agente: (nombre: string) => `Agente ${nombre}`,
    agenteNota: 'a cargo de la pregunta',
    agentePendiente: 'Agente',
    consulta: (agente: string) => `Consulta a ${agente}`,
    salida: 'Filtro de salida',
    salidaNota: 'revisa el texto del modelo',
    salidaDetuvoNota: 'detuvo el texto del modelo',
    salidaOmitida: 'sin texto del modelo que revisar',
    respuesta: 'Respuesta',
    asesorNota: 'texto fijo: sugiere hablar con un asesor',
    fijaNota: 'texto fijo, sin pasar por un agente',
    detenidaNota: 'texto fijo: la pregunta no llegó a la IA',
    falloNota: 'texto fijo: algo falló',
    salidaDetuvo: 'texto fijo: un filtro detuvo lo que escribió el modelo',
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

    detalleFiltro:
      'Un filtro de reglas revisa cada pregunta antes de enviarla al modelo. Si la detiene, sale un mensaje fijo.',
    detalleFiltroDetuvo:
      'Son reglas en código. Reconocieron algo que el chat no permite y detuvieron la pregunta: no la recibió el orquestador, ningún agente ni el modelo.',
    recordada: (numero: number, agente: string) => `Pregunta ${numero}, ${agente}`,
    sinAgente: 'sin agente',
    /** El historial de `src/quindara/sesion.py`: igual para quien elige y para quien responde. */
    detalleContexto: (conOrquestador: boolean, tope: number) =>
      `${conOrquestador ? 'El orquestador y el agente elegido reciben lo mismo' : 'El agente recibe'}: hasta ${tope} preguntas anteriores con sus respuestas, sin importar qué agente las dio. Los resultados de las herramientas no se guardan.`,
    suma: 'Se suma',
    sale: 'Sale la más antigua',
    detalleSiguiente: (tope: number) =>
      `Se conservan las últimas ${tope} preguntas con sus respuestas. Los resultados de las herramientas no se guardan.`,
    detalleSinGuardar: 'El contexto queda como estaba.',
    /** El backend guarda el turno al enviar la respuesta: la página no siempre sabe si alcanzó. */
    detalleSiguienteCortada:
      'Esta pregunta no terminó y aquí no se suma. El chat la guarda al enviar la respuesta: si se cortó justo en ese momento, pudo quedar guardada.',
    detalleOrquestador:
      'Lee la pregunta y elige un agente de la lista, o ninguno. El motivo es la frase que entregó junto con su decisión.',
    detalleOrquestadorPendiente: 'Todavía no ha elegido.',
    detalleNoElegido: 'El orquestador no lo eligió para esta pregunta.',
    atiende: 'Atiende',
    detalleAsesor:
      'Como ningún agente atiende el tema, el código responde con un texto fijo que sugiere hablar con un asesor.',
    detalleFija:
      'Esta pregunta terminó sin llegar a un agente. Pasa cuando algo falla antes de elegir quién la atiende.',
    detalleAgente: 'Puede usar sus herramientas antes de responder.',
    detalleFallo:
      'Algo falló antes de tener la respuesta completa y el código respondió con un texto fijo.',
    detalleSalidaOmitida:
      'Este filtro revisa lo que escribe el modelo. Esta vez no hubo una respuesta completa del modelo que revisar: salió un texto fijo.',
    detalleRespuesta:
      'Otro filtro revisa lo que escribe el modelo antes de mostrarlo. Si lo detiene, sale un mensaje fijo.',
    detalleSalidaDetuvo:
      'El filtro de salida detuvo el texto del modelo y el código respondió con un mensaje fijo.',
    detalleSinCupo: 'El turno terminó sin respuesta del agente.',
    detalleCortada: 'Esta pregunta no terminó y no hay registro de este paso.',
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

  entrada: {
    titulo: 'Esto es una demo',
    avisos: [
      'Quindara Financiera no existe. Las personas, los créditos y las respuestas son ficticios.',
      'No escribas datos personales, tuyos ni de nadie. Google, que da el modelo de IA gratis, puede guardar y leer lo que escribas.',
      'Los datos de la demo y lo que se escribe aquí se borran con el primer uso de cada día.',
    ],
    confirmar:
      'Entiendo que es una demo, tengo 18 años o más y no estoy en el Espacio Económico Europeo, Suiza ni el Reino Unido.',
    codigo: 'Código de acceso',
    sinCodigo: '¿No tienes código?',
    pedirCodigo: 'Pídemelo por LinkedIn',
    entrar: 'Entrar al chat',
    revisando: 'Revisando…',
    despertando:
      'Despertando el chat en vivo de la demo. Puede tardar un minuto; mientras tanto, puedes ver las conversaciones grabadas.',
    sinRespuesta: 'El chat en vivo de la demo no respondió',
    reintentar: 'Volver a intentar',
    sinConexion: 'No hay conexión con la demo. Vuelve a intentarlo.',
  },

  enVivo: {
    demoTitulo: (nombre: string) => `Esto es una demo y aquí conversas como ${nombre}`,
    demo: (nombre: string) =>
      `Quindara y ${nombre} son ficticios. La sesión de ${nombre} ya está abierta: el chat te responde con sus créditos y no sabe quién eres tú. Para ver otro caso, elige otra persona arriba.`,
    restantes: ({ codigo, conversacion }: { codigo: number; conversacion: number }) =>
      `Mensajes que te quedan: ${Math.min(conversacion, codigo)} en esta conversación y ${codigo} con tu código.`,
    topeTitulo: 'Esta conversación de la demo llegó a su límite',
    titulo: (nombre: string) => `Conversación en vivo como ${nombre}`,
    etiquetaChat: 'En vivo, es una demo',
    inicio: 'Pregunta por tus créditos, por un acuerdo de pago o por las reglas de Quindara: requisitos, tasas, pagos.',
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

  /** Quien conversa toma también el papel del asesor que decide su solicitud. */
  asesor: {
    aviso: '1 solicitud por decidir',
    anuncio: 'Tienes una solicitud por decidir como asesor.',
    titulo: 'Ahora tomas el rol de asesor',
    explicacion: (nombre: string) =>
      `Como ${nombre} pediste un acuerdo de pago. Solo vale si lo aprueba una persona, y en esta demo esa persona eres tú.`,
    acuerdo: 'Acuerdo',
    numero: (id: number) => `número ${id}`,
    credito: 'Crédito',
    nombreCredito: (producto: string, id: number) => `${producto}, número ${id}`,
    vencido: 'Vencido',
    propuesta: 'Propuesta',
    cuotas: (cuotas: number, valor: string) => `${cuotas} cuotas de ${valor}`,
    regla: (dias: number, maximo: number) =>
      `Cumple las reglas: tiene ${dias} días de mora, el máximo es ${maximo}, y no hay otro acuerdo pendiente ni aprobado.`,
    cargando: 'Buscando la solicitud…',
    aprobar: 'Aprobar',
    rechazar: 'Rechazar',
    despues: 'Decidir después',
    reintentar: 'Reintentar',
    vuelves: (nombre: string) => `Vuelves a ser ${nombre}`,
    decidiste: {
      aprobado: (id: number) => `Aprobaste el acuerdo ${id}.`,
      rechazado: (id: number) => `Rechazaste el acuerdo ${id}.`,
    },
    guardado: 'Quedó guardado en la base y el agente ya lo sabe.',
    preguntar: 'Preguntar en qué va mi acuerdo',
    pregunta: '¿En qué va mi acuerdo?',
    cerrar: 'Cerrar',
    enElChat: {
      aprobado: (id: number) => `Un asesor aprobó el acuerdo ${id}.`,
      rechazado: (id: number) => `Un asesor rechazó el acuerdo ${id}.`,
    },
  },

  sinCupo: {
    titulo: 'Esto es una demo y el chat en vivo no está disponible',
    tituloCupo: 'Esto es una demo y se quedó sin cupo',
    volver: 'Mientras tanto, puedes ver las conversaciones grabadas.',
    motivos: {
      apagado: 'El chat en vivo de esta demo está apagado por ahora.',
      codigo_invalido: 'Ese código no es válido. Revisa que esté completo.',
      codigo_vencido: 'El código para esta demo ya venció. Pídele otro a quien te lo dio.',
      muchos_intentos: 'Hubo varios códigos equivocados. Espera 15 minutos y vuelve a intentarlo.',
      proveedor:
        'Quindara es una demo con un modelo de IA gratuito, y se agotó lo que permite usar. Intenta de nuevo en un minuto; si sigue igual, vuelve mañana.',
      tope_codigo: 'Es una demo con mensajes limitados y ya usaste todos los de tu código.',
      tope_conversacion:
        'Como es una demo, cada conversación tiene un máximo de mensajes. Empieza otra para seguir.',
      tope_diario:
        'Es una demo gratuita con un máximo de mensajes al día, y los de hoy ya se usaron. Vuelve mañana.',
    } satisfies Record<MotivoSinCupo, string>,
  },
} as const

/** Lo que dice el chat cuando un turno se queda sin cupo. */
export function textoSinCupo(motivo: MotivoSinCupo): string {
  return `${TEXTOS.sinCupo.titulo}.\n\n${TEXTOS.sinCupo.motivos[motivo]}`
}

/** "Al día" o "45 días de mora", con los días que trae la grabación. */
export function situacionDe(diasMora: number): string {
  return diasMora > 0 ? TEXTOS.ficha.mora(diasMora) : TEXTOS.ficha.alDia
}

const AGENTES: Readonly<Record<string, string>> = {
  atencion_cliente: 'Atención al cliente',
  estado_cuenta: 'Estado de cuenta',
  cobranza: 'Cobranza',
  talento_humano: 'Talento Humano',
  orquestador: 'Orquestador',
  /** Quien firma los textos fijos de un filtro, un fallo o la falta de cupo. */
  aviso: 'Mensaje automático',
}

/** Resumen de las descripciones de `src/quindara/api/agentes.py`, con las que decide el orquestador. */
const TEMAS: Readonly<Record<string, string>> = {
  cobranza:
    'el acuerdo de pago de lo que la persona tiene vencido: si puede pedirlo, en cuántas cuotas, hacerlo y en qué va.',
  estado_cuenta: 'los créditos que ya tiene la persona: saldo, cuotas, pagos, mora y certificado.',
  atencion_cliente:
    'las reglas iguales para todos, como requisitos, tasas y acuerdos, y las peticiones, quejas y reclamos.',
}

/** Los temas de un agente; `undefined` si la página no lo conoce. */
export function temasDe(codigo: string): string | undefined {
  return Object.hasOwn(TEMAS, codigo) ? TEMAS[codigo] : undefined
}

/** Nombre de un agente o de quien da `quienResponde`; uno desconocido sale sin guiones bajos. */
export function nombreAgente(codigo: string): string {
  return Object.hasOwn(AGENTES, codigo) ? AGENTES[codigo] : codigo.replaceAll('_', ' ')
}

const LISTA = new Intl.ListFormat('es')

/** "Uno, dos y tres". */
export function enumerar(nombres: Iterable<string>): string {
  return LISTA.format(nombres)
}

const FORMATO_FECHA = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'America/Bogota',
})

export function formatearFecha(iso: string): string {
  return FORMATO_FECHA.format(new Date(iso))
}

const FORMATO_FECHA_SIN_HORA = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'long',
  timeZone: 'America/Bogota',
})

export function formatearFechaSinHora(iso: string): string {
  return FORMATO_FECHA_SIN_HORA.format(new Date(iso))
}

// Un día sin hora se lee y se escribe en UTC: con otra zona se correría al día anterior.
const FORMATO_DIA = new Intl.DateTimeFormat('es-CO', { dateStyle: 'long', timeZone: 'UTC' })

/** `2027-01-02` queda como "2 de enero de 2027". */
export function formatearDia(dia: string): string {
  return FORMATO_DIA.format(new Date(`${dia}T00:00:00Z`))
}
