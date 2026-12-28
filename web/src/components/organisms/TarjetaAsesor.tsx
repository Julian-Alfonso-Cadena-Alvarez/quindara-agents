import { useEffect, useId, useRef } from 'react'

import type { Acuerdo } from '../../api/acuerdo.ts'
import type { Decision } from '../../api/asesor.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { Boton } from '../atoms/Boton.tsx'
import { BotonTexto } from '../atoms/BotonTexto.tsx'
import { CambioDeRol } from '../molecules/CambioDeRol.tsx'
import { DatosFicha } from '../molecules/DatosFicha.tsx'
import estilos from './TarjetaAsesor.module.css'

interface Props {
  nombre: string
  /** `null` mientras llega. */
  acuerdo: Acuerdo | null
  error: string | null
  ocupado: boolean
  /** El agente está respondiendo: todavía no se le puede preguntar. */
  agenteOcupado: boolean
  onDecidir: (decision: Decision) => void
  onReintentar: () => void
  onDespues: () => void
  onPreguntar: () => void
  onCerrar: () => void
}

const textos = TEXTOS.asesor

/** La solicitud de quien conversa, vista por el asesor que la aprueba o la rechaza. */
export function TarjetaAsesor({
  nombre,
  acuerdo,
  error,
  ocupado,
  agenteOcupado,
  onDecidir,
  onReintentar,
  onDespues,
  onPreguntar,
  onCerrar,
}: Props) {
  const idTitulo = useId()
  const titulo = useRef<HTMLHeadingElement>(null)
  const estado = acuerdo?.estado ?? 'pendiente'
  const decidido = estado !== 'pendiente'
  const salir = decidido ? onCerrar : onDespues
  // También al decidir: el botón que tenía el foco desaparece.
  useEffect(() => titulo.current?.focus({ preventScroll: true }), [decidido])

  return (
    <>
      <div className={estilos.velo} onClick={salir} />
      <section
        role="dialog"
        aria-labelledby={idTitulo}
        className={estilos.tarjeta}
        onKeyDown={({ key }) => {
          if (key === 'Escape') salir()
        }}
      >
        <CambioDeRol
          ref={titulo}
          id={idTitulo}
          a={decidido ? 'cliente' : 'asesor'}
          titulo={decidido ? textos.vuelves(nombre) : textos.titulo}
        />
        <div className={estilos.cuerpo}>
          {acuerdo && estado !== 'pendiente' ? (
            <>
              <p>
                <strong>{textos.decidiste[estado](acuerdo.id)}</strong> {textos.guardado}
              </p>
              <Boton variante="principal" inactivo={agenteOcupado} onClick={onPreguntar}>
                {textos.preguntar}
              </Boton>
              <BotonTexto onClick={onCerrar}>{textos.cerrar}</BotonTexto>
            </>
          ) : (
            <>
              <p>{textos.explicacion(nombre)}</p>
              {acuerdo && (
                <>
                  <DatosFicha
                    datos={[
                      [textos.acuerdo, textos.numero(acuerdo.id)],
                      [textos.credito, textos.nombreCredito(acuerdo.producto, acuerdo.creditoId)],
                      [textos.vencido, acuerdo.valorVencido],
                      [textos.propuesta, textos.cuotas(acuerdo.cuotas, acuerdo.valorCuota)],
                    ]}
                  />
                  <p className={estilos.regla}>
                    {textos.regla(acuerdo.diasMora, acuerdo.diasMoraMaximo)}
                  </p>
                </>
              )}
              {!acuerdo && !error && <p>{textos.cargando}</p>}
              {error && <p role="alert">{error}</p>}
              {acuerdo ? (
                <div className={estilos.acciones}>
                  <Boton
                    variante="principal"
                    inactivo={ocupado}
                    onClick={() => onDecidir('aprobar')}
                  >
                    {textos.aprobar}
                  </Boton>
                  <Boton inactivo={ocupado} onClick={() => onDecidir('rechazar')}>
                    {textos.rechazar}
                  </Boton>
                </div>
              ) : (
                error && <Boton onClick={onReintentar}>{textos.reintentar}</Boton>
              )}
              <BotonTexto onClick={onDespues}>{textos.despues}</BotonTexto>
            </>
          )}
        </div>
      </section>
    </>
  )
}
