import { DECISIONES, ESTADOS_ACUERDO, type Acuerdo } from './acuerdo.ts'
import { FILTROS, MOTIVOS_SIN_CUPO, type EventoAgente, type Fuente } from './eventos.ts'
import {
  CANALES,
  ESTADOS_CREDITO,
  type Contexto,
  type CreditoContexto,
  type EventoGrabado,
  type Grabacion,
  type ResumenGrabacion,
  type TurnoGrabado,
} from './grabacion.ts'

/** Una grabación no se pudo cargar o no cumple el formato. El mensaje se puede mostrar. */
export class ErrorGrabacion extends Error {
  override name: string = 'ErrorGrabacion'
}

/** El archivo no se pudo descargar: reintentar puede servir. */
export class ErrorDescarga extends ErrorGrabacion {
  override name = 'ErrorDescarga'
}

type Objeto = Record<string, unknown>

function fallar(ruta: string, esperado: string): never {
  throw new ErrorGrabacion(`Grabación inválida: "${ruta}" debe ser ${esperado}.`)
}

function objeto(valor: unknown, ruta: string): Objeto {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    fallar(ruta, 'un objeto')
  }
  return valor as Objeto
}

function lista(valor: unknown, ruta: string): unknown[] {
  if (!Array.isArray(valor)) fallar(ruta, 'una lista')
  return valor
}

function listaConElementos(valor: unknown, ruta: string): unknown[] {
  const elementos = lista(valor, ruta)
  if (elementos.length === 0) fallar(ruta, 'una lista con al menos un elemento')
  return elementos
}

function texto(valor: unknown, ruta: string): string {
  if (typeof valor !== 'string' || valor.trim() === '') fallar(ruta, 'un texto no vacío')
  return valor
}

/** Acepta el texto vacío: por ejemplo, el resumen de una herramienta sin resultados. */
function textoOVacio(valor: unknown, ruta: string): string {
  if (typeof valor !== 'string') fallar(ruta, 'un texto')
  return valor
}

function entero(valor: unknown, ruta: string): number {
  if (typeof valor !== 'number' || !Number.isSafeInteger(valor)) fallar(ruta, 'un número entero')
  return valor
}

/** Para las marcas que solo van cuando aplican. */
function verdadero(valor: unknown, ruta: string): true {
  if (valor !== true) fallar(ruta, 'true')
  return valor
}

function cantidad(valor: unknown, ruta: string): number {
  const numero = entero(valor, ruta)
  if (numero < 0) fallar(ruta, 'un número entero que no sea negativo')
  return numero
}

function unoDe<const T extends string | number>(
  valor: unknown,
  opciones: readonly T[],
  ruta: string,
): T {
  const opcion = opciones.find((candidata) => candidata === valor)
  if (opcion === undefined) fallar(ruta, `uno de estos valores: ${opciones.join(', ')}`)
  return opcion
}

const FORMATO_ID = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/

/** El id también es el nombre del archivo, así que no puede llevar rutas ni caracteres especiales. */
export function validarId(valor: unknown, ruta = 'id'): string {
  if (typeof valor !== 'string' || !FORMATO_ID.test(valor)) {
    fallar(ruta, 'un identificador en minúsculas, números, "-" o "_"')
  }
  return valor
}

const FECHA_CON_ZONA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/

function fechaConZona(valor: unknown, ruta: string): string {
  if (
    typeof valor !== 'string' ||
    !FECHA_CON_ZONA.test(valor) ||
    Number.isNaN(Date.parse(valor))
  ) {
    fallar(ruta, 'una fecha ISO 8601 con zona horaria')
  }
  return valor
}

const DIA = /^\d{4}-\d{2}-\d{2}$/

/** Un día sin hora. Rechaza los que no existen, como el 31 de febrero. */
function dia(valor: unknown, ruta: string): string {
  if (typeof valor === 'string' && DIA.test(valor)) {
    const fecha = new Date(`${valor}T00:00:00Z`)
    if (!Number.isNaN(fecha.getTime()) && fecha.toISOString().startsWith(valor)) return valor
  }
  return fallar(ruta, 'una fecha AAAA-MM-DD')
}

/** El documento y el ancla forman un enlace: no pueden llevar rutas ni caracteres especiales. */
function validarFuente(valor: unknown, ruta: string): Fuente {
  const f = objeto(valor, ruta)
  return {
    documento: validarId(f.documento, `${ruta}.documento`),
    titulo: texto(f.titulo, `${ruta}.titulo`),
    seccion: texto(f.seccion, `${ruta}.seccion`),
    ancla: validarId(f.ancla, `${ruta}.ancla`),
  }
}

/** Valida un evento suelto. Sirve igual para una grabación y para un mensaje SSE. */
export function validarEvento(nombre: unknown, datos: unknown, ruta = 'evento'): EventoAgente {
  const r = `${ruta}.datos`
  const d = objeto(datos, r)
  switch (nombre) {
    case 'enrutamiento': {
      const opciones = listaConElementos(d.opciones, `${r}.opciones`).map((opcion, i) =>
        texto(opcion, `${r}.opciones[${i}]`),
      )
      return {
        evento: nombre,
        datos: {
          opciones,
          elegido: d.elegido === null ? null : unoDe(d.elegido, opciones, `${r}.elegido`),
          motivo: texto(d.motivo, `${r}.motivo`),
        },
      }
    }
    case 'agente_activo':
      return { evento: nombre, datos: { agente: texto(d.agente, `${r}.agente`) } }
    case 'consulta_agente':
      return {
        evento: nombre,
        datos: {
          de: texto(d.de, `${r}.de`),
          a: texto(d.a, `${r}.a`),
          pregunta: texto(d.pregunta, `${r}.pregunta`),
          respuesta_resumida: textoOVacio(d.respuesta_resumida, `${r}.respuesta_resumida`),
          salto: unoDe(d.salto, [1, 2], `${r}.salto`),
        },
      }
    case 'herramienta':
      return {
        evento: nombre,
        datos: {
          agente: texto(d.agente, `${r}.agente`),
          nombre: texto(d.nombre, `${r}.nombre`),
          argumentos_sin_pii: objeto(d.argumentos_sin_pii, `${r}.argumentos_sin_pii`),
          resultado_resumido: textoOVacio(d.resultado_resumido, `${r}.resultado_resumido`),
          ...(d.creditos !== undefined && {
            creditos: lista(d.creditos, `${r}.creditos`).map((id, i) =>
              entero(id, `${r}.creditos[${i}]`),
            ),
          }),
        },
      }
    case 'pendiente_aprobacion':
      return {
        evento: nombre,
        datos: { tipo: texto(d.tipo, `${r}.tipo`), id: entero(d.id, `${r}.id`) },
      }
    case 'respuesta':
      return {
        evento: nombre,
        datos: {
          texto: texto(d.texto, `${r}.texto`),
          ...(d.bloqueo !== undefined && {
            bloqueo: unoDe(d.bloqueo, FILTROS, `${r}.bloqueo`),
          }),
          ...(d.fallo !== undefined && { fallo: verdadero(d.fallo, `${r}.fallo`) }),
          ...(d.fuentes !== undefined && {
            fuentes: lista(d.fuentes, `${r}.fuentes`).map((fuente, i) =>
              validarFuente(fuente, `${r}.fuentes[${i}]`),
            ),
          }),
        },
      }
    case 'sin_cupo':
      return {
        evento: nombre,
        datos: { motivo: unoDe(d.motivo, MOTIVOS_SIN_CUPO, `${r}.motivo`) },
      }
    default:
      return fallar(`${ruta}.evento`, 'uno de los eventos del contrato')
  }
}

function validarTurno(valor: unknown, ruta: string): TurnoGrabado {
  const turno = objeto(valor, ruta)
  let anterior = 0
  const eventos = listaConElementos(turno.eventos, `${ruta}.eventos`).map(
    (crudo, i): EventoGrabado => {
      const rutaEvento = `${ruta}.eventos[${i}]`
      const evento = objeto(crudo, rutaEvento)
      const t = evento.t_ms
      if (typeof t !== 'number' || !Number.isFinite(t) || t < anterior) {
        fallar(`${rutaEvento}.t_ms`, `un número mayor o igual a ${anterior} (orden cronológico)`)
      }
      anterior = t
      return { t_ms: t, ...validarEvento(evento.evento, evento.datos, rutaEvento) }
    },
  )
  const mensaje_usuario = texto(turno.mensaje_usuario, `${ruta}.mensaje_usuario`)
  if (turno.decision === undefined) return { mensaje_usuario, eventos }
  return { mensaje_usuario, eventos, decision: validarDecision(turno.decision, eventos, ruta) }
}

/** Solo se puede decidir el acuerdo que se pidió en ese turno. */
function validarDecision(
  valor: unknown,
  eventos: readonly EventoGrabado[],
  ruta: string,
): TurnoGrabado['decision'] {
  const d = objeto(valor, `${ruta}.decision`)
  const acuerdo_id = entero(d.acuerdo_id, `${ruta}.decision.acuerdo_id`)
  const pedido = eventos.some(
    (e) =>
      e.evento === 'pendiente_aprobacion' &&
      e.datos.tipo === 'acuerdo' &&
      e.datos.id === acuerdo_id,
  )
  if (!pedido) fallar(`${ruta}.decision.acuerdo_id`, 'un acuerdo pedido en ese turno')
  return { acuerdo_id, estado: unoDe(d.estado, DECISIONES, `${ruta}.decision.estado`) }
}

function validarCredito(valor: unknown, ruta: string): CreditoContexto {
  const c = objeto(valor, ruta)
  const proxima =
    c.proxima_cuota === null ? null : objeto(c.proxima_cuota, `${ruta}.proxima_cuota`)
  return {
    credito_id: entero(c.credito_id, `${ruta}.credito_id`),
    producto: texto(c.producto, `${ruta}.producto`),
    estado: unoDe(c.estado, ESTADOS_CREDITO, `${ruta}.estado`),
    monto: texto(c.monto, `${ruta}.monto`),
    tasa: texto(c.tasa, `${ruta}.tasa`),
    plazo_meses: cantidad(c.plazo_meses, `${ruta}.plazo_meses`),
    cuotas_pagadas: cantidad(c.cuotas_pagadas, `${ruta}.cuotas_pagadas`),
    cuotas_vencidas: cantidad(c.cuotas_vencidas, `${ruta}.cuotas_vencidas`),
    cuotas_por_vencer: cantidad(c.cuotas_por_vencer, `${ruta}.cuotas_por_vencer`),
    saldo: texto(c.saldo, `${ruta}.saldo`),
    valor_vencido: texto(c.valor_vencido, `${ruta}.valor_vencido`),
    vencida_desde: c.vencida_desde === null ? null : dia(c.vencida_desde, `${ruta}.vencida_desde`),
    dias_mora: cantidad(c.dias_mora, `${ruta}.dias_mora`),
    proxima_cuota: proxima && {
      numero: cantidad(proxima.numero, `${ruta}.proxima_cuota.numero`),
      vence: dia(proxima.vence, `${ruta}.proxima_cuota.vence`),
      valor: texto(proxima.valor, `${ruta}.proxima_cuota.valor`),
    },
  }
}

const PAGOS_MAXIMOS = 3

export function validarContexto(valor: unknown): Contexto {
  const c = objeto(valor, 'contexto')
  const pagos = lista(c.ultimos_pagos, 'contexto.ultimos_pagos')
  if (pagos.length > PAGOS_MAXIMOS) {
    fallar('contexto.ultimos_pagos', `una lista de máximo ${PAGOS_MAXIMOS} elementos`)
  }
  return {
    fecha_datos: dia(c.fecha_datos, 'contexto.fecha_datos'),
    saldo_total: texto(c.saldo_total, 'contexto.saldo_total'),
    valor_vencido_total: texto(c.valor_vencido_total, 'contexto.valor_vencido_total'),
    dias_mora: cantidad(c.dias_mora, 'contexto.dias_mora'),
    creditos: listaConElementos(c.creditos, 'contexto.creditos').map((credito, i) =>
      validarCredito(credito, `contexto.creditos[${i}]`),
    ),
    ultimos_pagos: pagos.map((crudo, i) => {
      const ruta = `contexto.ultimos_pagos[${i}]`
      const pago = objeto(crudo, ruta)
      return {
        credito_id: entero(pago.credito_id, `${ruta}.credito_id`),
        fecha: dia(pago.fecha, `${ruta}.fecha`),
        valor: texto(pago.valor, `${ruta}.valor`),
        canal: texto(pago.canal, `${ruta}.canal`),
      }
    }),
  }
}

function validarResumen(o: Objeto, prefijo: string): ResumenGrabacion {
  return {
    id: validarId(o.id, `${prefijo}id`),
    titulo: texto(o.titulo, `${prefijo}titulo`),
    personaje: texto(o.personaje, `${prefijo}personaje`),
    fecha_grabacion: fechaConZona(o.fecha_grabacion, `${prefijo}fecha_grabacion`),
  }
}

export function validarAcuerdo(valor: unknown): Acuerdo {
  const d = objeto(valor, 'acuerdo')
  const dinero = (campo: string) => texto(objeto(d[campo], campo).texto, `${campo}.texto`)
  return {
    id: entero(d.id, 'id'),
    creditoId: entero(d.credito_id, 'credito_id'),
    producto: texto(d.producto, 'producto'),
    valorVencido: dinero('valor_vencido'),
    diasMora: cantidad(d.dias_mora, 'dias_mora'),
    diasMoraMaximo: cantidad(d.dias_mora_maximo, 'dias_mora_maximo'),
    cuotas: cantidad(d.cuotas_propuestas, 'cuotas_propuestas'),
    valorCuota: dinero('valor_cuota'),
    estado: unoDe(d.estado, ESTADOS_ACUERDO, 'estado'),
  }
}

/** Convierte un JSON desconocido en `Grabacion` o lanza `ErrorGrabacion` con el campo que falla. */
export function validarGrabacion(valor: unknown): Grabacion {
  const g = objeto(valor, 'grabación')
  return {
    version: unoDe(g.version, [1], 'version'),
    ...validarResumen(g, ''),
    canal: unoDe(g.canal, CANALES, 'canal'),
    persona_id: entero(g.persona_id, 'persona_id'),
    modelo: texto(g.modelo, 'modelo'),
    // Opcional: una grabación sin ficha se reproduce igual.
    contexto: g.contexto == null ? undefined : validarContexto(g.contexto),
    turnos: listaConElementos(g.turnos, 'turnos').map((t, i) => validarTurno(t, `turnos[${i}]`)),
  }
}

/** Valida `index.json`. Una lista vacía es válida: todavía no hay grabaciones. */
export function validarIndice(valor: unknown): ResumenGrabacion[] {
  const vistos = new Set<string>()
  return lista(valor, 'index').map((crudo, i) => {
    const resumen = validarResumen(objeto(crudo, `index[${i}]`), `index[${i}].`)
    if (vistos.has(resumen.id)) fallar(`index[${i}].id`, `único ("${resumen.id}" está repetido)`)
    vistos.add(resumen.id)
    return resumen
  })
}
