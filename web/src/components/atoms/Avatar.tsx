import type { ReactNode } from 'react'

import estilos from './Avatar.module.css'

interface Dibujo {
  clase: string
  contenido: ReactNode
}

const ANTENA = (
  <>
    <path className={estilos.antena} d="M24 15V10" />
    <circle className={estilos.adorno} cx="24" cy="9" r="2.4" />
  </>
)

const CARA = (
  <g data-cara="bot">
    <rect className={estilos.figura} x="11" y="15" width="26" height="20" rx="8" />
    <circle className={estilos.fondo} cx="19" cy="24" r="2.4" />
    <circle className={estilos.fondo} cx="29" cy="24" r="2.4" />
    <path className={estilos.boca} d="M20 29.6q4 2.8 8 0" />
  </g>
)

const PERSONA = (
  <g className={estilos.figura}>
    <circle cx="24" cy="17" r="7.5" />
    <path d="M9.5 39.5a14.5 13.5 0 0 1 29 0z" />
  </g>
)

const BOT_DESCONOCIDO: Dibujo = {
  clase: estilos.desconocido,
  contenido: (
    <>
      {ANTENA}
      {CARA}
    </>
  ),
}

/** Un Map, y no un objeto: un código como `constructor` tampoco debe encontrar nada. */
const DIBUJOS = new Map<string, Dibujo>([
  ['cliente', { clase: estilos.cliente, contenido: PERSONA }],
  [
    'asesor',
    {
      clase: estilos.asesor,
      contenido: (
        <>
          {PERSONA}
          <g data-accesorio="carne">
            <path className={estilos.cinta} d="M20 26.5l4 5 4-5" />
            <rect className={estilos.fondo} x="20" y="31" width="8" height="8.5" rx="1.5" />
          </g>
        </>
      ),
    },
  ],
  [
    'aviso',
    {
      clase: estilos.aviso,
      contenido: (
        <>
          <path className={estilos.senal} d="M24 11l14 24.5H10z" />
          <path className={estilos.exclamacion} d="M24 19v8M24 31.8v.1" />
        </>
      ),
    },
  ],
  [
    'orquestador',
    {
      clase: estilos.orquestador,
      contenido: (
        <>
          <g data-accesorio="antenas">
            <path className={estilos.antena} d="M20 15l-4-6M28 15l4-6" />
            <circle className={estilos.adorno} cx="15.6" cy="8.4" r="2.4" />
            <circle className={estilos.adorno} cx="32.4" cy="8.4" r="2.4" />
          </g>
          {CARA}
        </>
      ),
    },
  ],
  [
    'estado_cuenta',
    {
      clase: estilos.estadoCuenta,
      contenido: (
        <>
          {ANTENA}
          {CARA}
          <g className={estilos.gafas} data-accesorio="gafas">
            <circle cx="18.6" cy="24" r="4.4" />
            <circle cx="29.4" cy="24" r="4.4" />
            <path d="M23 24h2" />
          </g>
        </>
      ),
    },
  ],
  [
    'atencion_cliente',
    {
      clase: estilos.atencionCliente,
      contenido: (
        <>
          {CARA}
          <g data-accesorio="diadema">
            <path className={estilos.arco} d="M9.5 24v-2a14.5 13 0 0 1 29 0v2" />
            <rect className={estilos.adorno} x="7" y="21" width="5" height="9" rx="2.5" />
            <rect className={estilos.adorno} x="36" y="21" width="5" height="9" rx="2.5" />
            <path className={estilos.microfono} d="M38.5 30q-.5 7-9 7.4" />
            <circle className={estilos.adorno} cx="28.6" cy="37.4" r="1.9" />
          </g>
        </>
      ),
    },
  ],
  [
    'cobranza',
    {
      clase: estilos.cobranza,
      contenido: (
        <>
          {ANTENA}
          {CARA}
          <g data-accesorio="corbatin">
            <path className={estilos.adorno} d="M24 39l-7-3.4v6.8zM24 39l7-3.4v6.8z" />
            <circle className={estilos.figura} cx="24" cy="39" r="1.8" />
          </g>
        </>
      ),
    },
  ],
  [
    'talento_humano',
    {
      clase: estilos.talentoHumano,
      contenido: (
        <>
          {CARA}
          <g className={estilos.adorno} data-accesorio="corazon">
            <path d="M24 13.2c-5.2-3.2-5-7.4-2.4-7.7 1.3-.1 2.1.7 2.4 1.5.3-.8 1.1-1.6 2.4-1.5 2.6.3 2.8 4.5-2.4 7.7z" />
          </g>
        </>
      ),
    },
  ],
])

interface Props {
  /** `cliente`, `asesor`, `aviso`, `orquestador` o el código de un agente. */
  quien: string
  tamano?: 's' | 'm' | 'l'
}

/** Quién habla o actúa. Decorativo: quien lo usa escribe el nombre. */
export function Avatar({ quien, tamano = 'm' }: Props) {
  const { clase, contenido } = DIBUJOS.get(quien) ?? BOT_DESCONOCIDO
  return (
    <svg
      className={`${estilos.avatar} ${estilos[tamano]} ${clase}`}
      viewBox="0 0 48 48"
      aria-hidden="true"
    >
      <circle className={estilos.fondo} cx="24" cy="24" r="24" />
      {contenido}
    </svg>
  )
}
