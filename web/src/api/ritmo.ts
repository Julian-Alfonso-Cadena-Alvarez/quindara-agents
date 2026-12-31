/**
 * Único lugar con los tiempos de la conversación, en milisegundos a velocidad 1. Los del diagrama
 * están en `estilos/variables.css`.
 *
 * Con los topes, un intercambio (pregunta, recorrido y respuesta) nunca pasa de `INTERCAMBIO_MAXIMO_MS`:
 * el primero se ve completo en menos de 10 s desde que se abre la página. Todos van al mismo ritmo,
 * sin importar cuántos haya.
 */
export const RITMO = {
  /** Promedio por letra de una pregunta. */
  letraMs: 45,
  /** Una pregunta más larga se escribe más rápido para no pasar de aquí. */
  preguntaMaximaMs: 2400,
  /** Pregunta ya escrita, antes de enviarla. */
  antesDeEnviarMs: 300,

  /** Tope de espera entre dos eventos. */
  esperaMaximaMs: 900,
  /** Tope para todas las esperas de una pregunta: si se pasan, se acortan por igual. */
  esperasPorTurnoMaximaMs: 2700,

  /** Promedio por grupo de palabras de una respuesta. */
  grupoMs: 130,
  /** Una respuesta más larga sale más rápido para no pasar de aquí. */
  respuestaMaximaMs: 3500,

  /** Para leer la respuesta antes de que se empiece a escribir la pregunta siguiente. */
  pausaEntreTurnosMs: 1800,
}

export const INTERCAMBIO_MAXIMO_MS =
  RITMO.preguntaMaximaMs +
  RITMO.antesDeEnviarMs +
  RITMO.esperasPorTurnoMaximaMs +
  RITMO.respuestaMaximaMs

/** Cuánto sigue montado lo que se va. Iguales a sus `--duracion-*` de `estilos/variables.css`. */
export const SALIDA_MS = { pantalla: 130, pliegue: 300, hoja: 340 } as const

/** Entre dos cambios del texto: más seguido no se alcanza a ver y solo gasta. */
export const CUADRO_MS = 16
