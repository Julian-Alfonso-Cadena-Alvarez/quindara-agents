import type { Historial } from '../../api/historial.ts'
import type { Decision, EventoAccion, Recorrido } from '../../api/recorrido.ts'
import type { Turno } from '../../api/turnos.ts'
import { nombreHerramienta } from '../../contenido/herramientas.ts'
import { nombreAgente, temasDe, TEXTOS } from '../../contenido/textos.ts'
import type { Detalle } from '../molecules/DetallePaso.tsx'
import type { Estado, Realce } from '../molecules/NodoRecorrido.tsx'
import { pasoDelContexto, pasoSiguiente } from './pasosContexto.ts'

const textos = TEXTOS.recorrido

/** Lo que muestra un paso: su caja y, al abrirlo, su detalle. */
export interface PasoVisible {
  clave: string
  titulo: string
  nota?: string
  /** Por qué eligió el orquestador, con sus palabras. */
  motivo?: string
  estado: Estado
  realce?: Realce
  /** De quién es el dibujo que acompaña al título. */
  avatar?: string
  /** Su caja muestra el contexto: el que recibió esta pregunta o el que recibirá la siguiente. */
  contexto?: 'antes' | 'siguiente'
  detalle: Omit<Detalle, 'titulo'>
}

export interface PasosVisibles {
  pregunta: PasoVisible
  filtro: PasoVisible
  contexto: PasoVisible
  /** `null` si no intervino. */
  orquestador: PasoVisible | null
  /** Entre los que eligió el orquestador, en su orden; el elegido es también `agente`. */
  opciones: PasoVisible[]
  /** `null` si la pregunta no llegó a ninguno. */
  agente: PasoVisible | null
  usadas: PasoVisible[]
  libres: PasoVisible[]
  salida: PasoVisible
  respuesta: PasoVisible
  siguiente: PasoVisible
}

const codigoTecnico = (valor: string) => ({ nombre: textos.tecnico, valor, codigo: true })

function argumentos(datos: Record<string, unknown>): string {
  return Object.entries(datos)
    .map(([nombre, valor]) => {
      return `${nombre}: ${typeof valor === 'string' ? valor : JSON.stringify(valor)}`
    })
    .join(', ')
}

function pasoDeAccion(accion: EventoAccion, i: number): PasoVisible {
  const comun = { clave: `accion-${i}`, estado: 'hecho' } as const
  switch (accion.evento) {
    case 'herramienta': {
      const { nombre, agente, argumentos_sin_pii, resultado_resumido } = accion.datos
      const resultado = resultado_resumido || textos.sinResultado
      return {
        ...comun,
        titulo: nombreHerramienta(nombre),
        nota: resultado,
        detalle: {
          datos: [
            codigoTecnico(nombre),
            { nombre: textos.quien, valor: nombreAgente(agente) },
            {
              nombre: textos.argumentos,
              valor: argumentos(argumentos_sin_pii) || textos.sinArgumentos,
            },
            { nombre: textos.resultado, valor: resultado },
          ],
        },
      }
    }
    case 'consulta_agente': {
      const { de, a, pregunta, respuesta_resumida } = accion.datos
      const resultado = respuesta_resumida || textos.sinResultado
      return {
        ...comun,
        titulo: textos.consulta(nombreAgente(a)),
        nota: resultado,
        detalle: {
          datos: [
            { nombre: textos.de, valor: nombreAgente(de) },
            { nombre: textos.preguntaConsulta, valor: pregunta },
            { nombre: textos.resultado, valor: resultado },
          ],
        },
      }
    }
    case 'agente_activo': {
      const { agente } = accion.datos
      return {
        ...comun,
        titulo: textos.agente(nombreAgente(agente)),
        nota: textos.agenteNota,
        detalle: { datos: [codigoTecnico(agente)] },
      }
    }
  }
}

function pasoDelOrquestador(decision: Decision | null, cortada: boolean): PasoVisible {
  const comun = { clave: 'orquestador', titulo: textos.orquestador, avatar: 'orquestador' }
  if (decision === null) {
    const falta = cortada ? textos.detalleCortada : textos.detalleOrquestadorPendiente
    return {
      ...comun,
      nota: textos.orquestadorNota,
      estado: cortada ? 'sin_dato' : 'pendiente',
      detalle: { texto: `${textos.detalleOrquestador} ${falta}` },
    }
  }
  const { elegido, motivo } = decision
  return {
    ...comun,
    nota: elegido === null ? textos.ninguno : undefined,
    motivo,
    estado: 'hecho',
    detalle: {
      datos: [{ nombre: textos.motivo, valor: motivo }],
      texto: textos.detalleOrquestador,
    },
  }
}

const temas = (codigo: string) => {
  const valor = temasDe(codigo)
  return valor === undefined ? [] : [{ nombre: textos.atiende, valor }]
}

/** Lo que faltaba cuando la pregunta se detuvo o se cayó la conexión. */
const sinLlegar = {
  nota: textos.sinDato,
  estado: 'sin_dato',
  detalle: { texto: `${textos.detalleRespuesta} ${textos.detalleCortada}` },
} as const

function pasoSalida({ salida, bloqueo }: Recorrido, cortada: boolean): PasoVisible {
  const comun = { clave: 'salida', titulo: textos.salida, estado: salida }
  if (cortada) return { ...comun, ...sinLlegar }
  if (salida === 'omitida') {
    return { ...comun, nota: textos.salidaOmitida, detalle: { texto: textos.detalleSalidaOmitida } }
  }
  return bloqueo === 'salida'
    ? {
        ...comun,
        realce: 'relleno',
        nota: textos.salidaDetuvoNota,
        detalle: { texto: textos.detalleSalidaDetuvo },
      }
    : { ...comun, nota: textos.salidaNota, detalle: { texto: textos.detalleRespuesta } }
}

/** Lo que lee un lector de pantalla al abrir un paso. */
export function leerDetalle({ titulo, detalle: { datos = [], texto } }: PasoVisible): string {
  return [titulo, ...datos.map(({ nombre, valor }) => `${nombre}: ${valor}`), texto]
    .filter(Boolean)
    .join('. ')
}

/** Dónde terminó la pregunta y, si no fue un agente quien respondió, quién lo hizo. */
function pasoFinal(
  { orquestador, agente, salida, final, bloqueo }: Recorrido,
  cortada: boolean,
): PasoVisible {
  const comun = { clave: 'respuesta', titulo: textos.respuesta } as const
  if (cortada) return { ...comun, ...sinLlegar }
  if (final === null) {
    return { ...comun, estado: 'pendiente', detalle: { texto: textos.detalleRespuesta } }
  }
  const [titulo, nota, texto] =
    final.evento.evento === 'sin_cupo'
      ? [textos.sinCupo, textos.sinCupoNota, textos.detalleSinCupo]
      : bloqueo === 'entrada'
        ? [textos.respuesta, textos.detenidaNota, textos.detalleFiltroDetuvo]
      : bloqueo === 'salida'
        ? [textos.respuesta, textos.salidaDetuvo, textos.detalleSalidaDetuvo]
      : agente.codigo !== null && salida === 'omitida'
        ? [textos.respuesta, textos.falloNota, textos.detalleFallo]
      : agente.codigo !== null
        ? // Su caja no repite lo que dice, justo encima, el filtro de salida.
          [textos.respuesta, undefined, textos.detalleRespuesta]
        : orquestador?.decision
          ? [textos.respuesta, textos.asesorNota, textos.detalleAsesor]
          : [textos.respuesta, textos.fijaNota, textos.detalleFija]
  const delAgente = salida === 'hecho' && bloqueo === null
  const realce = delAgente ? 'relleno' : undefined
  return { ...comun, titulo, nota, estado: 'hecho', realce, detalle: { texto } }
}

export function pasosVisibles(
  recorrido: Recorrido,
  usuario: string,
  turno: Turno,
  historial: Historial,
  /** Pueden llegar más eventos de este turno. */
  abierto: boolean,
): PasosVisibles {
  const { filtro, orquestador, agente, acciones, libres, final } = recorrido
  const { codigo } = agente
  const detenida = recorrido.bloqueo === 'entrada'
  const cortada = final === null && !abierto
  const decision = orquestador?.decision ?? null
  const pasoAgente: PasoVisible = {
    clave: 'agente',
    avatar: codigo ?? undefined,
    realce: decision ? 'elegido' : undefined,
    titulo:
      codigo === null
        ? textos.agentePendiente
        : decision
          ? nombreAgente(codigo)
          : textos.agente(nombreAgente(codigo)),
    estado: agente.estado,
    nota: decision ? textos.elegido : textos.agenteNota,
    detalle: {
      datos: codigo === null ? [] : [codigoTecnico(codigo), ...temas(codigo)],
      texto: textos.detalleAgente,
    },
  }
  return {
    pregunta: {
      clave: 'pregunta',
      titulo: textos.pregunta(usuario),
      estado: 'hecho',
      avatar: 'cliente',
      detalle: { texto: turno.mensaje },
    },
    filtro: {
      clave: 'filtro',
      titulo: textos.filtro,
      estado: filtro,
      realce: detenida ? 'relleno' : undefined,
      nota: detenida
        ? textos.filtroDetuvo
        : filtro === 'sin_dato'
          ? textos.sinDato
          : textos.filtroNota,
      detalle: {
        texto: detenida
          ? textos.detalleFiltroDetuvo
          : filtro === 'sin_dato'
            ? textos.detalleSinDato
            : textos.detalleFiltro,
      },
    },
    contexto: pasoDelContexto(
      recorrido,
      historial,
      turno.conOrquestador || orquestador !== null,
      cortada,
    ),
    orquestador: orquestador && pasoDelOrquestador(decision, cortada),
    opciones: (decision?.opciones ?? []).map((opcion) =>
      opcion === codigo
        ? pasoAgente
        : {
            clave: `opcion-${opcion}`,
            avatar: opcion,
            titulo: nombreAgente(opcion),
            nota: textos.noElegido,
            estado: 'no_elegido',
            detalle: {
              datos: [codigoTecnico(opcion), ...temas(opcion)],
              texto: textos.detalleNoElegido,
            },
          },
    ),
    // Sin agente solo se muestra mientras pueda llegar uno, y no antes de que elija el orquestador.
    agente: codigo === null && (final || orquestador) ? null : pasoAgente,
    usadas: acciones.map(({ evento }, i) => pasoDeAccion(evento, i)),
    libres: libres.map(({ nombre }) => ({
      clave: nombre,
      titulo: nombreHerramienta(nombre),
      nota: cortada ? textos.sinDato : final ? textos.sinUsar : textos.sinUsarAun,
      estado: 'libre',
      detalle: {
        datos: [codigoTecnico(nombre)],
        texto: cortada
          ? textos.detalleCortada
          : final
            ? textos.detalleLibre
            : textos.detalleLibreAun,
      },
    })),
    salida: pasoSalida(recorrido, cortada),
    respuesta: pasoFinal(recorrido, cortada),
    siguiente: pasoSiguiente(turno.mensaje, historial, cortada),
  }
}
