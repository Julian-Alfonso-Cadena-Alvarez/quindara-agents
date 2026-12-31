import type { Hallazgo } from '../../api/hallazgos.ts'
import type { CreditoContexto } from '../../api/grabacion.ts'
import { nombreHerramienta } from '../../contenido/herramientas.ts'
import { formatearDia, nombreAgente, TEXTOS } from '../../contenido/textos.ts'
import estilos from './LoQueDiceLaBase.module.css'
import { TextoConCifras } from './TextoConCifras.tsx'

type Dato = readonly [nombre: string, valor: string]

/** Un hallazgo ya escrito: datos, a veces por crédito, o frases sueltas. */
interface Bloque {
  titulo: string
  grupos?: readonly { credito?: string; datos: readonly Dato[] }[]
  frases?: readonly string[]
}

const { ficha, detras, recorrido, conversacion } = TEXTOS

const nombreCredito = (c: CreditoContexto) => ficha.credito(c.producto, c.credito_id)

function proximoPago(c: CreditoContexto): Dato[] {
  const { proxima_cuota: cuota, vencida_desde: desde } = c
  const proxima: Dato[] = cuota
    ? [[ficha.proxima, ficha.cuota(cuota.numero, cuota.valor, formatearDia(cuota.vence))]]
    : []
  if (desde === null) return cuota ? proxima : [[ficha.proxima, ficha.sinProxima]]
  return [
    [ficha.valorVencido, c.valor_vencido],
    [ficha.desde, formatearDia(desde)],
    [ficha.diasMora, String(c.dias_mora)],
    ...proxima,
  ]
}

const porCredito = (
  creditos: readonly CreditoContexto[],
  datosDe: (c: CreditoContexto) => readonly Dato[],
) => creditos.map((c) => ({ credito: nombreCredito(c), datos: datosDe(c) }))

function escribir(h: Hallazgo): Bloque {
  switch (h.tipo) {
    case 'saldo':
      return {
        titulo: detras.saldo,
        grupos: [{ datos: h.creditos.map((c) => [nombreCredito(c), c.saldo]) }],
      }
    case 'proximo_pago':
      return { titulo: detras.proximoPago, grupos: porCredito(h.creditos, proximoPago) }
    case 'certificado':
      return { titulo: detras.certificado, grupos: porCredito(h.creditos, () => []) }
    case 'mora':
      return {
        titulo: detras.mora,
        grupos: porCredito(h.creditos, (c) => [
          [ficha.diasMora, String(c.dias_mora)],
          [ficha.valorVencido, c.valor_vencido],
        ]),
      }
    case 'pagos':
      return {
        titulo: ficha.pagos,
        grupos: [
          {
            datos: h.pagos.map((p) => [
              `${formatearDia(p.fecha)}, ${ficha.pago(p.canal, p.credito_id)}`,
              p.valor,
            ]),
          },
        ],
      }
    case 'secciones':
      return {
        titulo: detras.secciones,
        frases: h.fuentes.map((f) => conversacion.seccion(f.titulo, f.seccion)),
      }
    case 'resultado':
      return {
        titulo: nombreHerramienta(h.herramienta),
        frases: [
          h.resultado || recorrido.sinResultado,
          ...(h.decision ? [detras.decision[h.decision]] : []),
        ],
      }
    case 'consulta':
      return {
        titulo: detras.lePregunto(nombreAgente(h.de), nombreAgente(h.a)),
        grupos: [
          {
            datos: [
              [detras.pregunta, h.pregunta],
              [detras.respuesta, h.respuesta || recorrido.sinResultado],
            ],
          },
        ],
      }
  }
}

/** Lo que se consultó para una respuesta, en orden: con datos de la ficha o, sin ellos, el resumen. */
export function LoQueDiceLaBase({ hallazgos }: { hallazgos: readonly Hallazgo[] }) {
  return (
    <ul className={estilos.lista}>
      {hallazgos.map((hallazgo, i) => {
        const { titulo, grupos = [], frases = [] } = escribir(hallazgo)
        // Lo que se dijeron dos agentes se lee como en el chat.
        const dialogo = hallazgo.tipo === 'consulta'
        const clase = dialogo ? `${estilos.hallazgo} ${estilos.dialogo}` : estilos.hallazgo
        return (
          <li key={i} className={clase}>
            <h5 className={estilos.titulo}>{titulo}</h5>{' '}
            {grupos.map(({ credito, datos }, j) => (
              <div key={j} className={estilos.grupo}>
                {credito && <p>{credito} </p>}
                {datos.length > 0 && (
                  <dl>
                    {datos.map(([nombre, valor], k) => (
                      <div key={k} className={estilos.dato}>
                        <dt className={estilos.nombre}>{nombre}</dt>{' '}
                        <dd className={estilos.valor}>
                          {dialogo ? <TextoConCifras texto={valor} /> : valor}
                        </dd>{' '}
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            ))}
            {frases.map((frase) => (
              <p key={frase}>{frase} </p>
            ))}
          </li>
        )
      })}
    </ul>
  )
}
