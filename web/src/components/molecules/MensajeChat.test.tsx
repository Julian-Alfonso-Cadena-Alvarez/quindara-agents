import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { Fuente, Herramienta } from '../../api/eventos.ts'
import { SALIDA_MS } from '../../api/ritmo.ts'
import { MensajeChat } from './MensajeChat.tsx'
import { UsadoEnRespuesta } from './UsadoEnRespuesta.tsx'

const TEXTO = 'Debes $ 334.946 <b>hoy</b>.\n\nVence el 31 de diciembre de 2026.'

it('resalta las cifras sin cambiar el texto ni interpretar HTML', () => {
  const { container } = render(<MensajeChat quien="estado_cuenta" autor="Agente" texto={TEXTO} />)
  expect(container.querySelector('[class*="texto"]')!.textContent).toBe(TEXTO)
  expect(screen.getAllByRole('strong').map((e) => e.textContent)).toEqual([
    '$ 334.946',
    '31 de diciembre de 2026',
  ])
  expect(container.querySelector('b')).toBeNull()
})

it('no resalta lo que escribe la persona', () => {
  render(<MensajeChat propio quien="cliente" autor="Mariana" texto={TEXTO} />)
  expect(screen.queryByRole('strong')).toBeNull()
})

/** Escritura que la prueba mueve a mano. */
function manual() {
  let visibles = 0
  let avisar = () => {}
  return {
    obtenerVisibles: () => visibles,
    suscribir: (oyente: () => void) => {
      avisar = oyente
      return vi.fn()
    },
    mover: (n: number) => {
      visibles = n
      act(avisar)
    },
  }
}

/** El párrafo del globo. */
const parrafo = (container: HTMLElement) => container.querySelector('[class*="texto"]')!
/** Las palabras que todavía no se ven. */
const faltan = (container: HTMLElement) =>
  [...container.querySelectorAll('[class*="falta"]')].map((e) => e.textContent)

it('mientras se escribe, un lector de pantalla tiene el texto entero una sola vez', () => {
  vi.useFakeTimers()
  const escritura = manual()
  const { container, rerender } = render(
    <MensajeChat quien="estado_cuenta" autor="Agente" texto={TEXTO} escritura={escritura} />,
  )
  /** Lo que queda al quitar todo lo que no se lee. */
  const leido = () => {
    const copia = parrafo(container).cloneNode(true) as HTMLElement
    for (const e of copia.querySelectorAll('[aria-hidden="true"]')) e.remove()
    return copia.textContent
  }
  for (const n of [0, 5, 15, TEXTO.length]) {
    escritura.mover(n)
    expect(leido()).toBe(TEXTO)
  }
  expect(container.querySelector('[role="status"], [aria-live]')).toBeNull()

  // Las últimas palabras terminan de aparecer antes de quedar el texto corriente.
  rerender(<MensajeChat quien="estado_cuenta" autor="Agente" texto={TEXTO} />)
  expect(container.querySelector('[data-escribiendo]')).toBeNull()
  expect(faltan(container)).toEqual([])
  expect(leido()).toBe(TEXTO)
  act(() => vi.advanceTimersByTime(SALIDA_MS.palabra))
  expect(parrafo(container).textContent).toBe(TEXTO)
  expect(parrafo(container).querySelector('[aria-hidden]')).toBeNull()
})

it('las palabras que faltan ocupan su lugar y un monto nunca se parte', () => {
  const escritura = manual()
  const { container } = render(
    <MensajeChat quien="estado_cuenta" autor="Agente" texto={TEXTO} escritura={escritura} />,
  )
  const pintado = () => parrafo(container).querySelector('[aria-hidden="true"]')!.textContent
  expect(pintado()).toBe(TEXTO)
  expect(faltan(container).join('')).toBe(TEXTO)
  expect(faltan(container)).toContain('$ 334.946')
  expect(faltan(container)).toContain('31 de diciembre de 2026')
  escritura.mover('Debes'.length)
  expect(pintado()).toBe(TEXTO)
  expect(faltan(container).join('')).toBe(TEXTO.slice('Debes '.length))
  escritura.mover('Debes $ 334.946'.length)
  expect(faltan(container)).not.toContain('$ 334.946')
  expect(faltan(container).join('')).toBe(TEXTO.slice('Debes $ 334.946'.length))
})

it.each(['agente_nuevo', 'constructor', '__proto__'])(
  'el mensaje de un agente que la página no conoce (%s) lleva su nombre escrito',
  (quien) => {
    render(<MensajeChat quien={quien} autor="Agente nuevo" texto="Hola" />)
    expect(screen.getByText('Agente nuevo').className).not.toMatch(/undefined|function/)
  },
)

describe('lo usado en la respuesta', () => {
  const plazo: Fuente = {
    documento: 'requisitos',
    titulo: 'Requisitos para pedir un crédito',
    seccion: 'Tiempo de respuesta',
    ancla: 'tiempo-de-respuesta',
  }
  const pago: Fuente = {
    documento: 'pagos',
    titulo: 'Pagos',
    seccion: 'Pago anticipado',
    ancla: 'pago-anticipado',
  }
  const usar = (nombre: string, agente = 'estado_cuenta'): Herramienta => ({
    agente,
    nombre,
    argumentos_sin_pii: {},
    resultado_resumido: 'ok',
  })
  const vacio = { fuentes: [], herramientas: [], agente: 'estado_cuenta', oculta: false }

  it('el pie dice el documento y las herramientas', async () => {
    const abrir = vi.fn()
    const { container, rerender } = render(
      <UsadoEnRespuesta
        {...vacio}
        agente="atencion_cliente"
        fuentes={[plazo]}
        herramientas={[usar('buscar_politicas', 'atencion_cliente')]}
        onAbrirFuente={abrir}
      />,
    )
    const enlace = screen.getByRole('link', {
      name: /^Requisitos para pedir un crédito, «Tiempo de respuesta»\s*\(se abre en otra pestaña\)$/,
    })
    expect(enlace).toHaveAttribute('href', '/lineamientos#requisitos/tiempo-de-respuesta')
    expect(enlace).toHaveAttribute('target', '_blank')
    expect(enlace).toHaveAttribute('rel', 'noopener')
    expect(container).toHaveTextContent(/^Documento: Requisitos/)
    expect(container).toHaveTextContent(/Herramienta: Lineamientos$/)
    await userEvent.click(enlace)
    expect(abrir).toHaveBeenCalledOnce()

    const [creditos, proximo] = [usar('consultar_creditos'), usar('proximo_pago')]
    rerender(<UsadoEnRespuesta {...vacio} herramientas={[creditos, proximo, creditos]} />)
    expect(container).toHaveTextContent(/^Herramientas: Consultar créditos y Próximo pago$/)
    rerender(<UsadoEnRespuesta {...vacio} herramientas={[creditos, creditos]} />)
    expect(container).toHaveTextContent(/^Herramienta: Consultar créditos$/)
  })

  it('cuenta documentos, no secciones, y no repite ninguna', () => {
    const otra = { ...plazo, seccion: 'Edad', ancla: 'edad' }
    const { container, rerender } = render(
      <UsadoEnRespuesta {...vacio} fuentes={[plazo, otra, plazo]} />,
    )
    expect(container).toHaveTextContent(/^Documento: /)
    expect(screen.getAllByRole('link')).toHaveLength(2)
    rerender(<UsadoEnRespuesta {...vacio} fuentes={[plazo, pago]} />)
    expect(container).toHaveTextContent(/^Documentos: /)
  })

  it('la herramienta de un agente consultado dice de quién es', () => {
    const { container } = render(
      <UsadoEnRespuesta
        {...vacio}
        agente="cobranza"
        herramientas={[usar('consultar_mora', 'cobranza'), usar('consultar_creditos')]}
      />,
    )
    expect(container).toHaveTextContent(
      'Herramientas: Consultar mora y Consultar créditos (Estado de cuenta)',
    )
  })

  it('una herramienta y un agente desconocidos salen con un nombre legible', () => {
    const { container } = render(
      <UsadoEnRespuesta {...vacio} herramientas={[usar('ver_seguro', 'agente_nuevo')]} />,
    )
    expect(container).toHaveTextContent('Herramienta: Ver seguro (agente nuevo)')
  })

  it('sin documentos ni herramientas no hay pie', () => {
    const { container } = render(<UsadoEnRespuesta {...vacio} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('mientras se escribe, el pie no se ve pero ocupa su lugar', () => {
    const pie = (oculta: boolean) => (
      <UsadoEnRespuesta {...vacio} oculta={oculta} herramientas={[usar('proximo_pago')]} />
    )
    const { container, rerender } = render(pie(true))
    expect(container.querySelector('[class*="oculta"]')).toHaveTextContent('Próximo pago')
    rerender(pie(false))
    expect(container.querySelector('[class*="oculta"]')).toBeNull()
    expect(container).toHaveTextContent('Próximo pago')
  })
})
