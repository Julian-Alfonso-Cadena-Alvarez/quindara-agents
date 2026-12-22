import { useId, type ReactNode } from 'react'

import type { DatosPorEvento } from '../../api/eventos.ts'
import type { EventoPanel } from '../../api/turnos.ts'
import { nombreAgente, TEXTOS } from '../../contenido/textos.ts'
import { FichaPanel, type DatoFicha } from '../molecules/FichaPanel.tsx'
import estilos from './PanelAgente.module.css'

export type Herramienta = DatosPorEvento['herramienta']

interface Props {
  pregunta: number
  eventos: readonly EventoPanel[]
  respondido: boolean
  /** Contenido extra de una herramienta, por ejemplo la descarga del certificado. */
  extra?: (herramienta: Herramienta) => ReactNode
}

const textos = TEXTOS.conversacion

function datosDeHerramienta(herramienta: Herramienta): DatoFicha[] {
  const argumentos = Object.entries(herramienta.argumentos_sin_pii)
    .map(([nombre, valor]) => {
      return `${nombre}: ${typeof valor === 'string' ? valor : JSON.stringify(valor)}`
    })
    .join(', ')
  return [
    { nombre: textos.argumentos, valor: argumentos || textos.sinArgumentos },
    { nombre: textos.resultado, valor: herramienta.resultado_resumido || textos.sinResultado },
  ]
}

/** La copia de cada pregunta: qué herramientas usó el agente y a quién consultó, en orden. */
export function PanelAgente({ pregunta, eventos, respondido, extra }: Props) {
  const idTitulo = useId()
  return (
    <section className={estilos.panel} aria-labelledby={idTitulo}>
      <h3 id={idTitulo} className={estilos.titulo}>
        {textos.herramientas(pregunta)}
      </h3>
      {eventos.length === 0 && (
        <p className={estilos.nota}>
          {respondido ? textos.sinHerramientas : textos.sinHerramientasAun}
        </p>
      )}
      <ol className={estilos.lista}>
        {eventos.map((evento, i) => (
          <li key={i} className={estilos.renglon}>
            {evento.evento === 'herramienta' ? (
              <FichaPanel
                titulo={<code>{evento.datos.nombre}</code>}
                detalle={nombreAgente(evento.datos.agente)}
                datos={datosDeHerramienta(evento.datos)}
              >
                {extra?.(evento.datos)}
              </FichaPanel>
            ) : (
              <FichaPanel
                titulo={textos.consulta(
                  nombreAgente(evento.datos.de),
                  nombreAgente(evento.datos.a),
                )}
                detalle={evento.datos.pregunta}
                datos={[
                  {
                    nombre: textos.resultado,
                    valor: evento.datos.respuesta_resumida || textos.sinResultado,
                  },
                ]}
              />
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
