import type { Decision, EstadoPaso, EventoAccion, Recorrido } from '../../api/recorrido.ts'
import { nombreHerramienta } from '../../contenido/herramientas.ts'
import { nombreAgente, temasDe, TEXTOS } from '../../contenido/textos.ts'
import type { Detalle } from '../molecules/DetallePaso.tsx'

const textos = TEXTOS.recorrido

/** Lo que muestra un paso: su caja y, al abrirlo, su detalle. */
export interface PasoVisible {
  clave: string
  titulo: string
  nota?: string
  /** Por qué eligió el orquestador, con sus palabras. */
  motivo?: string
  estado: EstadoPaso | 'libre' | 'no_elegido'
  /** Donde se decidió la pregunta: la caja rellena. */
  destacado?: boolean
  detalle: Omit<Detalle, 'titulo'>
}

export interface PasosVisibles {
  pregunta: PasoVisible
  filtro: PasoVisible
  /** `null` si no intervino. */
  orquestador: PasoVisible | null
  /** Entre los que eligió el orquestador, en su orden; el elegido es también `agente`. */
  opciones: PasoVisible[]
  /** `null` si la pregunta no llegó a ninguno. */
  agente: PasoVisible | null
  usadas: PasoVisible[]
  libres: PasoVisible[]
  respuesta: PasoVisible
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

function pasoDelOrquestador(decision: Decision | null): PasoVisible {
  const comun = { clave: 'orquestador', titulo: textos.orquestador }
  if (decision === null) {
    return {
      ...comun,
      nota: textos.orquestadorNota,
      estado: 'pendiente',
      detalle: { texto: `${textos.detalleOrquestador} ${textos.detalleOrquestadorPendiente}` },
    }
  }
  const { elegido, motivo } = decision
  return {
    ...comun,
    nota: elegido === null ? textos.ninguno : undefined,
    motivo,
    estado: 'hecho',
    detalle: { texto: textos.detalleOrquestador },
  }
}

const temas = (codigo: string) => {
  const valor = temasDe(codigo)
  return valor === undefined ? [] : [{ nombre: textos.atiende, valor }]
}

/** Dónde terminó la pregunta y, si no fue un agente quien respondió, quién lo hizo. */
function pasoFinal({ orquestador, agente, final, bloqueo }: Recorrido): PasoVisible {
  const comun = { clave: 'respuesta', titulo: textos.respuesta } as const
  if (final === null) {
    const detalle = { texto: textos.detalleRespuesta }
    return { ...comun, nota: textos.respuestaNota, estado: 'pendiente', detalle }
  }
  const [titulo, nota, texto] =
    final.evento.evento === 'sin_cupo'
      ? [textos.sinCupo, textos.sinCupoNota, textos.detalleSinCupo]
      : bloqueo === 'entrada'
        ? [textos.respuesta, textos.detenidaNota, textos.detalleFiltroDetuvo]
      : bloqueo === 'salida'
        ? [textos.respuesta, textos.salidaDetuvo, textos.detalleSalidaDetuvo]
      : agente.codigo !== null
        ? [textos.respuesta, textos.respuestaNota, textos.detalleRespuesta]
        : orquestador?.decision
          ? [textos.respuesta, textos.asesorNota, textos.detalleAsesor]
          : [textos.respuesta, textos.fijaNota, textos.detalleFija]
  return { ...comun, titulo, nota, estado: 'hecho', detalle: { texto } }
}

export function pasosVisibles(
  recorrido: Recorrido,
  usuario: string,
  mensaje: string,
): PasosVisibles {
  const { filtro, orquestador, agente, acciones, libres, final } = recorrido
  const { codigo } = agente
  const detenida = recorrido.bloqueo === 'entrada'
  const decision = orquestador?.decision ?? null
  const pasoAgente: PasoVisible = {
    clave: 'agente',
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
      detalle: { texto: mensaje },
    },
    filtro: {
      clave: 'filtro',
      titulo: textos.filtro,
      estado: filtro,
      destacado: detenida,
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
    orquestador: orquestador && pasoDelOrquestador(decision),
    opciones: (decision?.opciones ?? []).map((opcion) =>
      opcion === codigo
        ? pasoAgente
        : {
            clave: `opcion-${opcion}`,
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
      nota: final ? textos.sinUsar : textos.sinUsarAun,
      estado: 'libre',
      detalle: {
        datos: [codigoTecnico(nombre)],
        texto: final ? textos.detalleLibre : textos.detalleLibreAun,
      },
    })),
    respuesta: pasoFinal(recorrido),
  }
}
