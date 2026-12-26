import { describe, expect, it } from 'vitest'

import { enlaceSeccion } from '../api/rutas.ts'
/**
 * Lo que devuelve `leer_carpeta` de `src/quindara/rag/documentos.py` para `data/docs/clientes`: son
 * los datos de las citas del agente. Si cambia un título, hay que copiarlos otra vez.
 */
import backend from './__fixtures__/anclas-backend.json'
import { crearAncla, leerDocumento, LINEAMIENTOS } from './lineamientos.ts'

describe('lineamientos', () => {
  it('tiene las mismas secciones y anclas que el backend, en el mismo orden', () => {
    const pagina = LINEAMIENTOS.flatMap(({ codigo, titulo, secciones }) =>
      secciones.map((s) => ({ documento: codigo, titulo, seccion: s.titulo, ancla: s.ancla })),
    )
    expect(pagina).toEqual(backend)
  })

  it('la misma ancla en dos documentos da dos enlaces', () => {
    const repetidas = backend.filter(({ ancla }) => ancla === 'tiempo-de-respuesta')
    expect(repetidas.map(({ documento }) => documento)).toEqual(['requisitos', 'pqrs'])
    const enlaces = backend.map(({ documento, ancla }) => enlaceSeccion(documento, ancla))
    expect(new Set(enlaces).size).toBe(backend.length)
  })

  it('ninguna sección queda vacía', () => {
    for (const { secciones } of LINEAMIENTOS) {
      for (const { parrafos } of secciones) expect(parrafos.join('').trim()).not.toBe('')
    }
  })

  it.each([
    ['¿Qué se cobra en mora?', 'que-se-cobra-en-mora'],
    ['Más de 90 días', 'mas-de-90-dias'],
    ['Año, señal y “comillas”', 'ano-senal-y-comillas'],
    ['  --Guiones--  ', 'guiones'],
  ])('ancla de %s', (titulo, ancla) => expect(crearAncla(titulo)).toBe(ancla))

  it('separa los párrafos, también con saltos de Windows', () => {
    expect(leerDocumento('../x/07-dos-palabras.md', '# T\r\n\r\n## S\r\n\r\nUno\r\n\r\nDos\r\n')).toEqual(
      {
        codigo: 'dos-palabras',
        titulo: 'T',
        secciones: [{ ancla: 's', titulo: 'S', parrafos: ['Uno', 'Dos'] }],
      },
    )
  })
})
