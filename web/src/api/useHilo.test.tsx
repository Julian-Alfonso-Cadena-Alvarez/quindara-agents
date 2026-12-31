import { render } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import { desplazar, HILO_AL_FINAL, medirHilo, vigilarPagina } from '../pruebas/desplazar.ts'
import { idPregunta } from './turnos.ts'
import { useHilo } from './useHilo.ts'

type Opciones = Partial<Parameters<typeof useHilo>[0]>

/** Un mensaje: a qué altura del hilo empieza y cuánto mide. */
interface Mensaje {
  arriba: number
  alto: number
  escribiendo?: boolean
}

function Sonda({ mensaje, ...opciones }: Opciones & { mensaje?: Mensaje }) {
  const hilo = useHilo({
    cambio: 1,
    activo: true,
    retomar: 1,
    suave: false,
    saltada: false,
    ...opciones,
  })
  return (
    <div ref={hilo} data-testid="hilo">
      <div id={idPregunta(2)} data-arriba={250} />
      {mensaje && (
        <div
          data-mensaje
          data-escribiendo={mensaje.escribiendo}
          data-arriba={mensaje.arriba}
          data-alto={mensaje.alto}
        />
      )}
    </div>
  )
}

const abrir = (props: Parameters<typeof Sonda>[0] = {}) => {
  const vista = render(<Sonda {...props} />)
  return {
    hilo: vista.getByTestId('hilo'),
    cambiar: (otras: Parameters<typeof Sonda>[0]) => vista.rerender(<Sonda {...otras} />),
    cerrar: vista.unmount,
  }
}

beforeEach(() => {
  medirHilo()
  const medida = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
  medida.mockImplementation(function (this: HTMLElement) {
    const { arriba, alto } = this.dataset
    if (arriba === undefined) return new DOMRect(0, 0, 0, 400)
    return new DOMRect(0, Number(arriba) - this.parentElement!.scrollTop, 0, Number(alto ?? 0))
  })
  return () => medida.mockRestore()
})

it('baja el hilo y nunca la página', () => {
  const deLaPagina = vigilarPagina()
  const { hilo, cambiar } = abrir({ cambio: 0, activo: false })
  expect(hilo.scrollTop).toBe(0)
  cambiar({ cambio: 1 })
  expect(hilo.scrollTop).toBe(HILO_AL_FINAL)
  expect(deLaPagina).not.toHaveBeenCalled()
})

it('no arrastra a quien subió a leer, y al enviar vuelve al final', () => {
  const { hilo, cambiar } = abrir()
  desplazar(hilo, 300)
  cambiar({ cambio: 2 })
  expect(hilo.scrollTop).toBe(300)
  // Bajar un poco, sin llegar al final, sigue siendo leer.
  desplazar(hilo, 400)
  cambiar({ cambio: 3 })
  expect(hilo.scrollTop).toBe(400)

  cambiar({ cambio: 4, retomar: 2 })
  expect(hilo.scrollTop).toBe(HILO_AL_FINAL)
})

it('volver cerca del final vuelve a seguir', () => {
  const { hilo, cambiar } = abrir()
  desplazar(hilo, 300)
  desplazar(hilo, HILO_AL_FINAL - 40)
  cambiar({ cambio: 2 })
  expect(hilo.scrollTop).toBe(HILO_AL_FINAL)
})

it('terminada, no mueve nada', () => {
  const { hilo, cambiar } = abrir()
  desplazar(hilo, HILO_AL_FINAL - 40)
  cambiar({ cambio: 2, activo: false })
  expect(hilo.scrollTop).toBe(HILO_AL_FINAL - 40)
})

it.each([
  ['mientras se escribe', true],
  ['ya completa', undefined],
])('una respuesta más alta que la ventana se ve desde su comienzo, %s', (_, escribiendo) => {
  const mensaje = { arriba: 300, alto: 700, escribiendo }
  const { hilo, cambiar } = abrir({ cambio: 0, activo: false, mensaje })
  cambiar({ cambio: 1, mensaje })
  expect(hilo.scrollTop).toBeGreaterThan(200)
  expect(hilo.scrollTop).toBeLessThanOrEqual(300)

  // Si ya va más abajo leyéndola, otro cambio no la devuelve.
  desplazar(hilo, 450)
  cambiar({ cambio: 2, mensaje })
  expect(hilo.scrollTop).toBe(450)
})

it('saltar al final baja aunque ya terminó', () => {
  const mensaje = { arriba: 300, alto: 700 }
  const { hilo, cambiar } = abrir({ mensaje })
  desplazar(hilo, 100)
  cambiar({ cambio: 2, activo: false, saltada: true, mensaje })
  expect(hilo.scrollTop).toBe(HILO_AL_FINAL)
  // Y después deja leer.
  desplazar(hilo, 100)
  cambiar({ cambio: 3, activo: false, saltada: true, mensaje })
  expect(hilo.scrollTop).toBe(100)
})

it('abrirEn deja esa pregunta arriba', () => {
  const { hilo, cambiar } = abrir({ cambio: 0, activo: false })
  cambiar({ cambio: 1, activo: false, saltada: true, abrirEn: 2 })
  expect(hilo.scrollTop).toBe(250)
})

it('abrirEn con una pregunta que no existe se queda al comienzo', () => {
  const { hilo } = abrir({ activo: false, saltada: true, abrirEn: 40 })
  expect(hilo.scrollTop).toBe(0)
})

it('lo que ya estaba al abrir se ve de una vez, también con suave', () => {
  expect(abrir({ suave: true }).hilo.scrollTop).toBe(HILO_AL_FINAL)
})

it('suave: se acerca por cuadros y al desmontar no queda ninguno pendiente', () => {
  vi.useFakeTimers()
  const { hilo, cambiar, cerrar } = abrir({ cambio: 0, activo: false, suave: true })
  cambiar({ cambio: 1, suave: true })
  expect(hilo.scrollTop).toBe(0)
  vi.advanceTimersToNextFrame()
  expect(hilo.scrollTop).toBe(HILO_AL_FINAL * 0.3)
  vi.advanceTimersToNextFrame()
  expect(hilo.scrollTop).toBeCloseTo(306)
  vi.advanceTimersByTime(1000)
  expect(hilo.scrollTop).toBe(HILO_AL_FINAL)
  expect(vi.getTimerCount()).toBe(0)

  cambiar({ cambio: 2, suave: true })
  expect(vi.getTimerCount()).toBe(1)
  cerrar()
  expect(vi.getTimerCount()).toBe(0)
})

it('suave: subir a mitad de camino lo detiene; su propio movimiento no', () => {
  vi.useFakeTimers()
  const { hilo, cambiar } = abrir({ cambio: 0, activo: false, suave: true })
  cambiar({ cambio: 1, suave: true })
  vi.advanceTimersToNextFrame()
  desplazar(hilo, hilo.scrollTop)
  expect(vi.getTimerCount()).toBe(1)
  desplazar(hilo, 120)
  expect(vi.getTimerCount()).toBe(0)
  cambiar({ cambio: 2, suave: true })
  vi.advanceTimersByTime(1000)
  expect(hilo.scrollTop).toBe(120)
})

it('suave: si la persona sube mientras algo se encoge, se queda donde ella lo dejó', () => {
  vi.useFakeTimers()
  const { hilo, cambiar } = abrir({ suave: true })
  cambiar({ suave: true, cambio: 2 })
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(980)
  desplazar(hilo, 300)
  vi.advanceTimersByTime(1000)
  expect(hilo.scrollTop).toBe(300)
  cambiar({ suave: true, cambio: 3 })
  vi.advanceTimersByTime(1000)
  expect(hilo.scrollTop).toBe(300)
})

it('suave: si algo se encoge, el tope que pone el navegador no cuenta como subir', () => {
  vi.useFakeTimers()
  const { hilo, cambiar } = abrir({ suave: true })
  expect(hilo.scrollTop).toBe(HILO_AL_FINAL)
  cambiar({ suave: true, cambio: 2 })
  const alto = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
  alto.mockReturnValue(980)
  desplazar(hilo, HILO_AL_FINAL - 20)
  alto.mockReturnValue(1010)
  vi.advanceTimersByTime(1000)
  expect(hilo.scrollTop).toBe(HILO_AL_FINAL + 10)
})
