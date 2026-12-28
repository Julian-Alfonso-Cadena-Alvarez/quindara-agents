/** Textos del inicio. Todo lo que se afirma aquí tiene que ser cierto hoy en el código. */
export const INICIO = {
  pagina: 'Quindara: agentes de IA a la vista',

  portada: {
    titular: 'Agentes de IA que consultan los datos antes de responder',
    texto:
      'Quindara es una financiera ficticia. Un orquestador lee cada pregunta de un cliente y elige quién la atiende: Estado de cuenta, que consulta sus créditos; Atención al cliente, que busca en las reglas de la financiera, o Cobranza, que arma acuerdos de pago.',
    aclaracion:
      'Esto es una demo: las personas y sus datos son inventados. Puedes ver conversaciones reales grabadas o, con un código de acceso, chatear en vivo.',
    demo: 'Ver la demo',
    codigo: 'Ver el código',
  },

  ejemplo: {
    /** La respuesta corta en la que se compara una cifra con la ficha. */
    persona: 2,
    pregunta: 1,
    titulo: (nombre: string) => `De la conversación grabada con ${nombre}`,
    consulto: 'El agente consultó',
    ficha: 'Lo que dice la base',
    vencido: 'Valor vencido',
    desde: 'Vencido desde',
    cargando: 'Cargando un ejemplo…',
    ver: 'Ver la conversación completa',
  },

  problema: {
    titulo: 'Qué resuelve',
    parrafos: [
      'Un modelo de lenguaje no conoce el saldo de un cliente ni las reglas de una financiera. Si le preguntan, puede inventar una respuesta que suena bien.',
      'Aquí el agente tiene la orden de consultar la base antes de dar una cifra. El saldo, lo vencido y los días de mora los calcula el código, no el modelo. El modelo entiende la pregunta, elige qué consultar y redacta la respuesta.',
      'Con las reglas pasa lo mismo: el agente las busca en los lineamientos y la respuesta enlaza la sección que citó, para que puedas leerla.',
    ],
    lineamientos: 'Leer los lineamientos',
  },

  recorrido: {
    titulo: 'Cómo funciona',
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
    titulo: 'Agentes',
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

  comprobar: {
    titulo: 'Cómo comprobar que es real',
    texto:
      'Cada conversación ocurrió con el modelo que aparece abajo y se grabó. Esta página la reproduce: no llama al modelo mientras la ves, y acorta las esperas largas.',
    pasos: [
      'Abre una conversación y despliega la ficha de la persona, encima del chat.',
      'Compara cada monto y cada fecha de las respuestas con la ficha.',
      'Abre el archivo original: trae las preguntas, cada herramienta que usó el agente, sus respuestas y el momento de cada paso, en milisegundos.',
    ],
    lista: 'Conversaciones grabadas',
    cargandoModelo: 'cargando…',
    sinModelo: 'no se pudo leer el archivo',
    ver: 'Ver la conversación',
    archivo: 'Archivo original (JSON)',
    de: (nombre: string) => `de ${nombre}`,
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
    negativas: 'Dos preguntas a las que la respuesta fue no:',
    /** `pregunta` es el lugar en la grabación; una prueba comprueba que siga siendo esa. */
    ejemplos: [
      { persona: 2, pregunta: 4, texto: 'Andrés pide un descuento' },
      { persona: 1, pregunta: 5, texto: 'Mariana pregunta por la deuda de su hermano' },
    ],
  },

  resultados: {
    titulo: 'Resultados',
    texto: 'Cada agente se prueba con preguntas que llegan al modelo real. El código revisa el resultado, sin otro modelo como juez.',
    resumen: (nombre: string, aprobados: number, casos: number) =>
      `${nombre}: ${aprobados} de ${casos} casos`,
    con: (modelo: string, fecha: string) => `Con ${modelo}, el ${fecha}.`,
    limite:
      'Las preguntas las escribió este mismo proyecto y son pocas: muestran que lo básico funciona, no que los agentes nunca se equivoquen.',
  },

  tecnologias: {
    titulo: 'Tecnologías',
    lista: [
      {
        nombre: 'Microsoft Agent Framework',
        texto: 'Conecta el modelo con las herramientas de cada agente. En Python.',
      },
      { nombre: 'Gemini', texto: 'El modelo de lenguaje, de Google.' },
      {
        nombre: 'FastAPI',
        texto: 'La API del chat. Envía cada paso apenas ocurre, por SSE (eventos del servidor).',
      },
      { nombre: 'PostgreSQL', texto: 'Guarda los clientes, créditos, cuotas, pagos, acuerdos y quejas de la demo.' },
      {
        nombre: 'pgvector y embeddings',
        texto:
          'Cada sección de los lineamientos se guarda como un vector, calculado con gemini-embedding-001. Así el agente encuentra las secciones más parecidas a la pregunta aunque use otras palabras.',
      },
      {
        nombre: 'React y TypeScript',
        texto: 'Esta página: reproduce las grabaciones, ofrece el chat en vivo y dibuja el recorrido de cada pregunta.',
      },
      {
        nombre: 'GitHub Actions y Cloudflare Pages',
        texto: 'Prueban cada cambio y publican la página.',
      },
      {
        nombre: 'Render y Neon',
        texto: 'Alojan la API y la base de datos del chat en vivo.',
      },
    ],
  },
} as const
