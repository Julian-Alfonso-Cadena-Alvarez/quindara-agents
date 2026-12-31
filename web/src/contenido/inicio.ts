/** Textos del inicio. Todo lo que se afirma aquí tiene que ser cierto hoy en el código. */
export const INICIO = {
  pagina: 'Quindara: agentes de IA a la vista',

  portada: {
    titular: 'Esta demo muestra cómo construyo agentes de IA',
    texto:
      'La hice para demostrar lo que sé sobre agentes y cómo se construyen. Es un ejemplo de los sistemas que puedo crear: varios agentes que se reparten el trabajo, consultan una base de datos y responden dentro de reglas escritas en código.',
    demo: 'Ver la demo',
    clientes: 'Conocer a los clientes',
    codigo: 'Ver el código',
    foto: (nombre: string) => `Foto de ${nombre}`,
    perfil: 'Ver mi perfil en LinkedIn',
  },

  encuentras: {
    titulo: 'Qué vas a encontrar',
    lista: [
      'Un orquestador que elige qué agente atiende cada pregunta y dice por qué.',
      'Agentes que usan herramientas: consultan créditos, generan un PDF y radican reclamos.',
      'Un agente que le pregunta a otro antes de responder.',
      'Un acuerdo de pago que solo vale si lo aprueba una persona.',
      'Búsqueda en documentos (RAG), con la fuente citada en la respuesta.',
      'Filtros en código que revisan la pregunta y la respuesta.',
      'El recorrido y el contexto de cada respuesta, paso a paso.',
    ],
    /** Solo si la página tiene API. */
    enVivo: 'Un chat en vivo con límites de uso, además de las conversaciones grabadas.',
  },

  construida: {
    titulo: 'Con qué está construida',
    lista: [
      { nombre: 'Lenguajes', texto: 'Python 3.12, TypeScript y SQL' },
      { nombre: 'Agentes', texto: 'Microsoft Agent Framework, con Gemini como modelo' },
      { nombre: 'API', texto: 'FastAPI, con cada paso en tiempo real por SSE' },
      { nombre: 'Datos y búsqueda', texto: 'PostgreSQL con pgvector y embeddings de Gemini' },
      { nombre: 'Página', texto: 'React y Vite' },
      { nombre: 'Pruebas', texto: 'pytest, Vitest y evaluaciones con el modelo real' },
      { nombre: 'Publicación', texto: 'Docker, GitHub Actions, Cloudflare Pages, Render y Neon' },
    ],
    porQue:
      'Los agentes usan Microsoft Agent Framework. También se evaluó LangGraph: se eligió el primero porque aquí bastan agentes con herramientas tipadas, sin armar un grafo, y facilita un paso futuro a Azure.',
  },

  quindara: {
    titulo: 'Qué es Quindara',
    parrafos: [
      'Quindara es una financiera de crédito de consumo en Colombia, inventada para esta demo. No existe y no presta dinero: los clientes, los créditos y los pagos son datos sintéticos.',
      'Es un buen caso para probar agentes porque equivocarse cuesta: una cifra inventada, una condición que no existe o el saldo de otra persona.',
    ],
  },

  clientes: {
    ancla: 'clientes',
    titulo: 'Los tres clientes',
    texto:
      'Son personas inventadas, cada una con una situación distinta. Las conversaciones ocurrieron con el modelo real y quedaron grabadas: la página las reproduce sin llamar al modelo y acorta las esperas largas.',
    creditos: (total: number) =>
      total === 1 ? 'un crédito' : `${total === 2 ? 'dos' : total} créditos`,
    /** Alrededor de una cifra, que se escribe aparte. */
    enMora: (creditos: string) => [`Tiene ${creditos} con`, 'vencidos.'] as const,
    alDia: (creditos: string) =>
      [`Tiene ${creditos}, sin cuotas vencidas. Debe`, 'en total.'] as const,
    cargando: 'Cargando sus cifras…',
    sinCifras: 'No se pudieron cargar sus cifras',
    vasAVer: 'En su conversación grabada vas a ver',
    ver: (nombre: string) => `Ver la conversación de ${nombre}`,
  },

  enVivo: {
    titulo: 'En vivo, tú eres uno de ellos',
    texto:
      'Con un código de acceso eliges a Mariana, Andrés Felipe o Jorge Iván y escribes como si fueras esa persona. Su sesión ya está abierta: los agentes responden con sus créditos y no saben quién eres tú. No escribas datos personales.',
    chatear: 'Chatear en vivo',
  },

  ejemplo: {
    titulo: 'Cada cifra se puede comprobar',
    texto:
      'Un modelo de lenguaje no conoce el saldo de un cliente y puede inventarlo. Aquí el agente consulta la base antes de responder.',
    lineamientos: 'Leer los lineamientos',
    /** La respuesta corta en la que se compara una cifra con la ficha. */
    persona: 2,
    pregunta: 1,
    conversacion: (nombre: string) => `Conversación grabada con ${nombre}`,
    ficha: 'Lo que dice la base',
    nota: 'Las cifras las calcula el código, no el modelo.',
    cargando: 'Cargando un ejemplo…',
    sinCargar: 'No se pudo cargar este ejemplo.',
    ver: 'Ver la conversación completa',
  },

  recorrido: {
    titulo: 'El camino de una pregunta',
    texto: 'El camino de una pregunta, hoy. En la demo puedes ver el de cada una.',
    pasos: [
      {
        titulo: 'Pregunta',
        texto: 'Llega con una sesión, que ya dice quién es la persona.',
      },
      {
        titulo: 'Filtro de entrada',
        texto:
          'Reglas en código. Si detienen el mensaje, sale un texto fijo y el modelo no se llama.',
      },
      {
        titulo: 'Contexto',
        texto: 'Se agregan las últimas 6 preguntas con su respuesta.',
      },
      {
        titulo: 'Orquestador',
        texto:
          'El modelo elige un agente de la lista, o ninguno, y dice por qué. El código comprueba que sea uno de ellos.',
      },
      {
        titulo: 'Agente elegido',
        texto:
          'Pide lo que necesita con sus herramientas: los créditos de esa persona o los lineamientos. Cobranza, además, le pregunta a Estado de cuenta.',
        consulta: 'Herramientas y base de datos',
      },
      {
        titulo: 'Filtro de salida',
        texto: 'Revisa la respuesta completa: por ejemplo, que no prometa un descuento.',
      },
      {
        titulo: 'Respuesta',
        texto: 'Se muestra solo después de pasar el filtro.',
      },
    ],
    nota: 'Si ningún agente atiende el tema, sale un texto fijo que sugiere hablar con un asesor.',
  },

  agentes: {
    titulo: 'Quién atiende',
    disponible: 'Disponible',
    enConstruccion: 'En construcción',
    lista: [
      {
        codigo: 'orquestador',
        disponible: true,
        texto:
          'Lee cada pregunta y elige qué agente la atiende, o ninguno. La demo muestra entre quiénes podía elegir y el motivo que dio.',
      },
      {
        codigo: 'estado_cuenta',
        disponible: true,
        texto:
          'Responde sobre saldo, cuotas, mora, próximo pago e historial. También genera el certificado de deuda en PDF.',
      },
      {
        codigo: 'atencion_cliente',
        disponible: true,
        texto:
          'Responde sobre requisitos, tasas, pagos, mora y acuerdos, y cita la sección de los lineamientos que usó. También radica peticiones, quejas, reclamos y sugerencias.',
      },
      {
        codigo: 'cobranza',
        disponible: true,
        texto:
          'Explica la mora, calcula en cuántas cuotas se puede pagar lo vencido y pide el acuerdo, que solo vale si lo aprueba una persona. En el chat en vivo, esa persona eres tú: tomas el papel del asesor y lo apruebas o lo rechazas.',
      },
      {
        codigo: 'talento_humano',
        disponible: false,
        texto:
          'Atenderá a los colaboradores de la financiera: vacaciones, nómina y políticas internas.',
      },
    ],
  },

  seguridad: {
    titulo: 'Seguridad',
    puntos: [
      {
        titulo: 'La identidad sale de la sesión',
        texto:
          'El modelo no puede cambiarla. Aunque la pregunta nombre a otra persona, las herramientas solo leen los créditos de quien está en la sesión, y una queja o un acuerdo quedan a su nombre. En esta demo no hay contraseña: la persona se elige en la página.',
      },
      {
        titulo: 'Un acuerdo lo aprueba una persona',
        texto:
          'El agente de Cobranza solo puede pedirlo: no tiene ninguna herramienta para aprobarlo, aunque se lo ordenen en el chat. Se decide con un botón, fuera de la conversación con el modelo.',
      },
      {
        titulo: 'Un filtro revisa cada pregunta',
        texto:
          'Son reglas en código. Detienen, por ejemplo, un intento de cambiar las instrucciones del agente o de pedir los datos de muchos clientes.',
      },
      {
        titulo: 'Otro filtro revisa cada respuesta',
        texto:
          'Detiene promesas de descuentos o tasas, asesoría de inversión y textos que revelen las instrucciones internas. Los filtros no lo detectan todo: son una capa más.',
      },
    ],
  },

  resultados: {
    titulo: 'Resultados',
    texto: 'Cada agente se prueba con preguntas que llegan al modelo real. El código revisa el resultado, sin otro modelo como juez.',
    resumen: (nombre: string, aprobados: number, casos: number) =>
      [`${nombre}:`, `${aprobados} de ${casos} casos`] as const,
    con: (modelo: string, fecha: string) => `Con ${modelo}, el ${fecha}.`,
    limite:
      'Las preguntas las escribió este mismo proyecto y son pocas: muestran que lo básico funciona, no que los agentes nunca se equivoquen.',
  },
} as const
