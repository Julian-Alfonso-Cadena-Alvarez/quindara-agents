import type { EventoAgente } from '../api/eventos.ts'

/** Eventos sueltos para armar turnos de prueba. */
export const ruta = (elegido: string | null, motivo = 'Por el tema.'): EventoAgente => ({
  evento: 'enrutamiento',
  datos: { opciones: ['estado_cuenta', 'atencion_cliente'], elegido, motivo },
})

export const activo = (agente = 'estado_cuenta'): EventoAgente => ({
  evento: 'agente_activo',
  datos: { agente },
})

export const herramienta = (
  nombre: string,
  resultado_resumido = 'ok',
  creditos?: number[],
): EventoAgente => ({
  evento: 'herramienta',
  datos: {
    agente: 'estado_cuenta',
    nombre,
    argumentos_sin_pii: { credito_id: 1 },
    resultado_resumido,
    ...(creditos && { creditos }),
  },
})

export const consulta: EventoAgente = {
  evento: 'consulta_agente',
  datos: {
    de: 'estado_cuenta',
    a: 'cobranza',
    pregunta: '¿Califica?',
    respuesta_resumida: 'Sí',
    salto: 1,
  },
}

export const respuesta: EventoAgente = { evento: 'respuesta', datos: { texto: 'Listo' } }
export const sinCupo: EventoAgente = { evento: 'sin_cupo', datos: { motivo: 'proveedor' } }
