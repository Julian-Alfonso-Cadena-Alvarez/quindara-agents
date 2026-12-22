import type { Fase } from '../../api/fuente.ts'
import { TEXTOS } from '../../contenido/textos.ts'
import { Boton } from '../atoms/Boton.tsx'
import { Desplegable } from '../atoms/Desplegable.tsx'
import { EtiquetaAdaptable } from '../atoms/EtiquetaAdaptable.tsx'
import { Icono } from '../atoms/Icono.tsx'
import estilos from './ControlesReproduccion.module.css'

const VELOCIDADES = [0.5, 1, 2, 4].map((valor) => ({
  valor,
  texto: `${String(valor).replace('.', ',')}×`,
}))

interface Props {
  fase: Fase
  velocidad: number
  pasosVistos: number
  totalPasos: number
  onPausar: () => void
  onReanudar: () => void
  onReiniciar: () => void
  onFinal: () => void
  onVelocidad: (velocidad: number) => void
}

export function ControlesReproduccion({
  fase,
  velocidad,
  pasosVistos,
  totalPasos,
  onPausar,
  onReanudar,
  onReiniciar,
  onFinal,
  onVelocidad,
}: Props) {
  const enCurso = fase === 'en_curso'
  const terminado = fase === 'terminado'
  const textos = TEXTOS.controles
  return (
    <div className={estilos.controles} role="group" aria-label={textos.titulo}>
      <Boton
        variante="principal"
        onClick={enCurso ? onPausar : terminado ? onReiniciar : onReanudar}
      >
        <Icono nombre={enCurso ? 'pausar' : 'reproducir'} />
        {enCurso ? textos.pausar : textos.reproducir}
      </Boton>
      <Boton onClick={onReiniciar}>
        <Icono nombre="reiniciar" />
        <EtiquetaAdaptable>{textos.reiniciar}</EtiquetaAdaptable>
      </Boton>
      <Boton onClick={onFinal} inactivo={terminado}>
        <Icono nombre="final" />
        <EtiquetaAdaptable>{textos.final}</EtiquetaAdaptable>
      </Boton>
      <Desplegable
        etiqueta={<EtiquetaAdaptable>{textos.velocidad}</EtiquetaAdaptable>}
        valor={velocidad}
        opciones={VELOCIDADES}
        onCambio={onVelocidad}
      />
      <p className={estilos.progreso}>{textos.progreso(pasosVistos, totalPasos)}</p>
    </div>
  )
}
