/** Clientes de la demo. Mismos datos que `src/quindara/personajes.py`, la fuente de su identidad. */
export interface Personaje {
  readonly clave: string
  readonly personaId: number
  readonly nombre: string
  readonly nombreCorto: string
  readonly descripcion: string
}

export const PERSONAJES: readonly Personaje[] = [
  {
    clave: 'clienta_al_dia',
    personaId: 1,
    nombre: 'Mariana Quintero Salazar',
    nombreCorto: 'Mariana',
    descripcion: 'Al día, con dos créditos',
  },
  {
    clave: 'cliente_mora_45',
    personaId: 2,
    nombre: 'Andrés Felipe Ocampo Ruiz',
    nombreCorto: 'Andrés Felipe',
    descripcion: '45 días de mora',
  },
  {
    clave: 'cliente_mora_120',
    personaId: 3,
    nombre: 'Jorge Iván Cárdenas Mejía',
    nombreCorto: 'Jorge Iván',
    descripcion: '120 días de mora',
  },
]
