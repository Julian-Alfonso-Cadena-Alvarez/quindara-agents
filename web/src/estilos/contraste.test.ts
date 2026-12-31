import { describe, expect, it } from 'vitest'

import css from './variables.css?raw'

type Tema = 'claro' | 'oscuro'
type Colores = Readonly<Record<string, string>>

const HOJAS = import.meta.glob<string>('../**/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})

function coloresDe(bloque: string): Colores {
  return Object.fromEntries(
    [...bloque.matchAll(/--color-([a-z-]+):\s*([^;]+);/g)].map(([, nombre, valor]) => [
      nombre,
      valor.trim(),
    ]),
  )
}

const [bloqueClaro, bloqueOscuro] = css.split('@media (prefers-color-scheme: dark)')
const claro = coloresDe(bloqueClaro)
// Lo que el bloque oscuro no cambia se hereda del claro.
const TEMAS: Readonly<Record<Tema, Colores>> = {
  claro,
  oscuro: { ...claro, ...coloresDe(bloqueOscuro) },
}

/** Luminancia relativa de WCAG 2. */
function luminancia(hex: string): number {
  expect(hex).toMatch(/^#[0-9a-f]{6}$/)
  const [r, g, b] = [1, 3, 5].map((inicio) => {
    const canal = Number.parseInt(hex.slice(inicio, inicio + 2), 16) / 255
    return canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contraste(tema: Tema, frente: string, fondo: string): number {
  const [menor, mayor] = [frente, fondo]
    .map((nombre) => luminancia(TEMAS[tema][nombre] ?? `falta --color-${nombre}`))
    .sort((a, b) => a - b)
  return (mayor + 0.05) / (menor + 0.05)
}

const BOTS = [
  'bot-estado-cuenta',
  'bot-atencion-cliente',
  'bot-cobranza',
  'bot-talento-humano',
] as const

const TEXTOS: [frente: string, fondo: string][] = [
  ...['tinta', 'tinta-suave'].flatMap((frente) =>
    ['fondo', 'hoja', 'consulta', 'acento-tenue'].map((fondo): [string, string] => [frente, fondo]),
  ),
  ['tinta', 'cifra'],
  // Segmento sin elegir, sobre la pista de "Grabada / En vivo".
  ['tinta', 'linea'],
  ...['acento', ...BOTS].flatMap((frente): [string, string][] => [
    [frente, 'hoja'],
    [frente, 'fondo'],
    [frente, 'acento-tenue'],
  ]),
  ['sobre-acento', 'acento'],
  ['sobre-banda', 'banda'],
  ['sobre-banda', 'pie'],
  ['sobre-llamado', 'llamado'],
  ['aviso-tinta', 'aviso'],
]

const LINEAS: [frente: string, fondo: string][] = [
  ['recorrido', 'hoja'],
  ['recorrido', 'fondo'],
  // Bordes de lo consultado: por dentro y, en los diagramas, por fuera.
  ['recorrido', 'consulta'],
  ['recorrido', 'acento-tenue'],
  // Foco del aviso de aprobación, dibujado dentro de la pastilla.
  ['hoja', 'tinta'],
  // Botones de la portada.
  ['llamado', 'banda'],
  ['borde-banda', 'banda'],
  ['borde-control', 'hoja'],
  ['borde-control', 'fondo'],
  // Casillas del medidor de contexto, que va sobre acento-tenue.
  ['borde-control', 'acento-tenue'],
  ['acento', 'acento-tenue'],
  // Casillas del contexto y borde del contexto siguiente, en cajas blancas o sin recorrer; y borde del
  // fondo deslizante, por dentro.
  ['acento', 'hoja'],
  // Sobre la pista de los segmentos: el foco y el borde del fondo deslizante.
  ['acento', 'linea'],
  // Bots del diagrama: sobre el agente elegido, la caja hecha y la que nadie eligió.
  ...['tinta', 'tinta-suave', ...BOTS].flatMap((circulo): [string, string][] =>
    ['consulta', 'hoja', 'acento-tenue'].map((fondo) => [circulo, fondo]),
  ),
  // Avatares: cara y accesorio sobre el círculo de cada bot, y silueta del cliente.
  ...['tinta', 'tinta-suave', ...BOTS].flatMap((circulo): [string, string][] => [
    ['sobre-acento', circulo],
    ['bot-adorno', circulo],
  ]),
]

describe.each<Tema>(['claro', 'oscuro'])('contraste en %s', (tema) => {
  it.each(TEXTOS)('texto: %s sobre %s llega a 4,5', (frente, fondo) => {
    expect(contraste(tema, frente, fondo)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(LINEAS)('línea o control: %s sobre %s llega a 3', (frente, fondo) => {
    expect(contraste(tema, frente, fondo)).toBeGreaterThanOrEqual(3)
  })
})

describe('colores', () => {
  // La tabla "Aspecto" del spec y los bots.
  it.each([
    ['fondo', '#f1f6f8', '#0c171c'],
    ['hoja', '#ffffff', '#14242b'],
    ['tinta', '#14232a', '#e6eff2'],
    ['tinta-suave', '#43555d', '#a9bcc4'],
    ['acento', '#0a4a5c', '#8fd0e3'],
    ['consulta', '#fff1e7', '#3a2618'],
    ['cifra', '#ffd3b5', '#6b3b1d'],
    ['recorrido', '#c55b20', '#f0935a'],
    ['borde-control', '#6f878f', '#6f8b96'],
    ['bot-estado-cuenta', '#0a4a5c', '#8fd0e3'],
    ['bot-atencion-cliente', '#a34815', '#f5a878'],
    ['bot-cobranza', '#5b3f8c', '#c4adf0'],
    ['bot-talento-humano', '#8a2f52', '#f0a3c0'],
  ])('%s es el del spec', (nombre, enClaro, enOscuro) => {
    expect([TEMAS.claro[nombre], TEMAS.oscuro[nombre]]).toEqual([enClaro, enOscuro])
  })

  it('ningún estilo usa un color que no existe', () => {
    const usados = Object.values(HOJAS).flatMap((hoja) =>
      [...hoja.matchAll(/var\(--color-([a-z-]+)/g)].map(([, nombre]) => nombre),
    )
    expect(usados).toContain('tinta')
    expect(usados.filter((nombre) => !(nombre in TEMAS.claro))).toEqual([])
  })
})
