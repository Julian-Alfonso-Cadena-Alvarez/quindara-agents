import type { ResumenGrabacion } from '../api/grabacion.ts'

/** Clientes de la demo. Mismos datos que `src/quindara/personajes.py`, la fuente de su identidad. */
export interface Personaje {
  readonly clave: string
  readonly personaId: number
  readonly nombre: string
  readonly nombreCorto: string
  readonly situacion: string
}

export const PERSONAJES: readonly Personaje[] = [
  {
    clave: 'clienta_al_dia',
    personaId: 1,
    nombre: 'Mariana Quintero Salazar',
    nombreCorto: 'Mariana',
    situacion: 'al día',
  },
  {
    clave: 'cliente_mora_45',
    personaId: 2,
    nombre: 'Andrés Felipe Ocampo Ruiz',
    nombreCorto: 'Andrés Felipe',
    situacion: '45 días de mora',
  },
  {
    clave: 'cliente_mora_120',
    personaId: 3,
    nombre: 'Jorge Iván Cárdenas Mejía',
    nombreCorto: 'Jorge Iván',
    situacion: '120 días de mora',
  },
]

/** Una grabación nombra a su personaje por el nombre o por la clave de `personajes.py`. */
export function esDe({ personaje }: ResumenGrabacion, { nombre, clave }: Personaje): boolean {
  return personaje === nombre || personaje === clave
}
