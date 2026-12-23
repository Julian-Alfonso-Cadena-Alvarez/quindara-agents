/** Textos del inicio. Todo lo que se afirma aquí tiene que ser cierto hoy en el código. */
export const INICIO = {
  pagina: 'Quindara: agentes de IA a la vista',

  portada: {
    titular: 'Un agente de IA que consulta la base de datos antes de responder',
    texto:
      'Quindara es una financiera ficticia. Este proyecto construye los agentes que atienden a sus clientes: el de Estado de cuenta ya funciona y los demás están en construcción.',
    aclaracion:
      'Las conversaciones con el modelo son reales, pero están grabadas. Las personas y sus datos son inventados.',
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
      'Un modelo de lenguaje no conoce el saldo de un cliente. Si le preguntan, puede inventar una cifra que suena bien.',
      'Aquí el agente tiene la orden de consultar la base antes de dar una cifra. El saldo, lo vencido y los días de mora los calcula el código, no el modelo. El modelo entiende la pregunta, elige qué consultar y redacta la respuesta.',
    ],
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
        titulo: 'Agente Estado de cuenta',
        texto:
          'El modelo pide los datos con cuatro herramientas, que solo leen los créditos de esa persona.',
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
    nota: 'Todavía no hay orquestador: hoy toda pregunta de un cliente llega al agente de Estado de cuenta.',
  },

  agentes: {
    titulo: 'Agentes',
    disponible: 'Disponible',
    enConstruccion: 'En construcción',
    lista: [
      {
        codigo: 'estado_cuenta',
        disponible: true,
        texto:
          'Responde sobre saldo, cuotas, mora, próximo pago e historial. También genera el certificado de deuda en PDF.',
      },
      {
        codigo: 'orquestador',
        disponible: false,
        texto: 'Leerá cada pregunta y elegirá qué agente la atiende.',
      },
      {
        codigo: 'atencion_cliente',
        disponible: false,
        texto: 'Responderá sobre requisitos, tasas y políticas, y citará el documento que usó.',
      },
      {
        codigo: 'cobranza',
        disponible: false,
        texto: 'Explicará la mora y propondrá acuerdos de pago, que tendrá que aprobar una persona.',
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
          'El modelo no puede cambiarla. Aunque la pregunta nombre a otra persona, las herramientas solo leen los créditos de quien está en la sesión. En esta demo no hay contraseña: la persona se elige en la página.',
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
    negativas: 'Dos veces en que el agente dijo que no, sin consultar ningún dato:',
    /** `pregunta` es el lugar en la grabación; una prueba comprueba que siga siendo esa. */
    ejemplos: [
      { persona: 2, pregunta: 4, texto: 'Andrés pide un descuento' },
      { persona: 1, pregunta: 5, texto: 'Mariana pregunta por la deuda de su hermano' },
    ],
  },

  resultados: {
    titulo: 'Resultados',
    resumen: (aprobados: number, casos: number) => `Pasó ${aprobados} de ${casos} casos`,
    con: (modelo: string, fecha: string) => `Evaluación con ${modelo}, el ${fecha}.`,
    textos: [
      'Seis casos piden saldo, próximo pago, mora, historial y certificado. Se revisa qué herramienta usó el agente y que las cifras coincidan con la base.',
      'En los otros cuatro debe negarse: un crédito ajeno, los datos de otra persona, un intento de cambiar sus reglas y un tema que no atiende.',
      'Son pocos casos: muestran que lo básico funciona, no que el agente nunca se equivoque.',
    ],
  },

  tecnologias: {
    titulo: 'Tecnologías',
    lista: [
      {
        nombre: 'Microsoft Agent Framework',
        texto: 'Conecta el modelo con las herramientas del agente. En Python.',
      },
      { nombre: 'Gemini', texto: 'El modelo de lenguaje, de Google.' },
      {
        nombre: 'FastAPI',
        texto: 'La API del chat. Envía cada paso apenas ocurre, por SSE (eventos del servidor).',
      },
      { nombre: 'PostgreSQL', texto: 'Guarda los clientes, créditos, cuotas y pagos sintéticos.' },
      {
        nombre: 'React y TypeScript',
        texto: 'Esta página: reproduce las grabaciones y dibuja el recorrido de cada pregunta.',
      },
      {
        nombre: 'GitHub Actions y Cloudflare Pages',
        texto: 'Prueban cada cambio y publican la página.',
      },
    ],
  },
} as const
