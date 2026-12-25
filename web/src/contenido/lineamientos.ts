/** Los mismos archivos que indexa el agente (`make index`), incluidos al compilar. */
const ARCHIVOS = import.meta.glob<string>('../../../data/docs/clientes/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})

export interface SeccionLineamientos {
  /** Única dentro del documento, no entre documentos. */
  ancla: string
  titulo: string
  parrafos: string[]
}

export interface Documento {
  /** Nombre del archivo sin número ni extensión. */
  codigo: string
  titulo: string
  secciones: SeccionLineamientos[]
}

/** La misma regla de `crear_ancla` en `src/quindara/rag/documentos.py`. */
export function crearAncla(titulo: string): string {
  return titulo
    .normalize('NFKD')
    .replace(/\P{ASCII}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** Lee un título `#` y secciones `##` con párrafos. El formato lo exige `make index`. */
export function leerDocumento(ruta: string, contenido: string): Documento {
  const [encabezado, ...bloques] = contenido.replaceAll('\r\n', '\n').split(/^## /m)
  return {
    codigo: ruta.replace(/^.*\/\d{2}-|\.md$/g, ''),
    titulo: encabezado.replace(/^\s*# /, '').trim(),
    secciones: bloques.map((bloque) => {
      const [titulo, ...lineas] = bloque.trim().split('\n')
      const parrafos = lineas.join('\n').trim().split(/\n\s*\n/)
      return { ancla: crearAncla(titulo), titulo: titulo.trim(), parrafos }
    }),
  }
}

export const LINEAMIENTOS: readonly Documento[] = Object.keys(ARCHIVOS)
  .toSorted()
  .map((ruta) => leerDocumento(ruta, ARCHIVOS[ruta]))
