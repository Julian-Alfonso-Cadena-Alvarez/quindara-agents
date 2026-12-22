import type { EstadoPaso, EventoAccion, Recorrido } from '../../api/recorrido.ts'
import { nombreHerramienta } from '../../contenido/herramientas.ts'
import { nombreAgente, TEXTOS } from '../../contenido/textos.ts'
import type { Detalle } from '../molecules/DetallePaso.tsx'

const textos = TEXTOS.recorrido

/** Lo que muestra un paso: su caja y, al abrirlo, su detalle. */
export interface PasoVisible {
  clave: string
  titulo: string
  nota?: string
  estado: EstadoPaso | 'libre'
  detalle: Omit<Detalle, 'titulo'>
}

export interface PasosVisibles {
  pregunta: PasoVisible
  filtro: PasoVisible
  agente: PasoVisible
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

export function pasosVisibles(
  { filtro, agente, acciones, libres, final }: Recorrido,
  usuario: string,
  mensaje: string,
): PasosVisibles {
  const { codigo } = agente
  const sinCupo = final?.evento.evento === 'sin_cupo'
  const sinDato = { estado: 'sin_dato', nota: textos.sinDato, detalle: { texto: textos.detalleSinDato } } as const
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
      nota: textos.filtroNota,
      detalle: { texto: textos.detalleFiltro },
      ...(filtro === 'sin_dato' && sinDato),
    },
    agente: {
      clave: 'agente',
      titulo: codigo === null ? textos.agentePendiente : textos.agente(nombreAgente(codigo)),
      estado: agente.estado,
      nota: textos.agenteNota,
      detalle: {
        datos: codigo === null ? [] : [codigoTecnico(codigo)],
        texto: textos.detalleAgente,
      },
      ...(agente.estado === 'sin_dato' && sinDato),
    },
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
    respuesta: {
      clave: 'respuesta',
      titulo: sinCupo ? textos.sinCupo : textos.respuesta,
      nota: sinCupo ? textos.sinCupoNota : textos.respuestaNota,
      estado: final ? 'hecho' : 'pendiente',
      detalle: { texto: sinCupo ? textos.detalleSinCupo : textos.detalleRespuesta },
    },
  }
}
