# Data Model

| Entidad | Campos clave | Relaciones y reglas |
|---|---|---|
| clientes | id, nombre, documento_enmascarado, canales_autorizados[] | 1–N creditos |
| creditos | id, cliente_id, producto, monto, tasa_ea, plazo_meses, estado (al_dia, en_mora, cancelado) | 1–N cuotas, pagos, acuerdos |
| cuotas | credito_id, numero, vence, valor, estado (pendiente, pagada, vencida) | dias_mora se calcula, no se guarda |
| pagos | credito_id, fecha, valor, canal | |
| acuerdos | id, credito_id, cuotas_propuestas, valor_cuota, estado (pendiente → aprobado / rechazado), aprobado_por, session_id (la conversación que lo pidió; nulo en el historial) | solo un acuerdo pendiente por crédito en cada conversación |
| gestiones | credito_id, canal, fecha_hora, resultado | rechazada si viola la Ley 2300 |
| pqrs | id, cliente_id, tipo, estado | |
| empleados | id, nombre, cargo, area, fecha_ingreso | 1–1 vacaciones, 1–N nomina |
| vacaciones | empleado_id, dias_disponibles, solicitudes[] | solicitud pendiente → aprobada / rechazada |
| nomina | empleado_id, mes, devengado, deducciones | |
| documentos | id, titulo, canal (clientes, interno), chunk, embedding (vector) | |
| sesiones | session_id, canal, persona_id, historial (últimos 6 turnos) | |
| codigos_acceso | codigo (SHA-256), empresa, vence, mensajes_usados | vence a los 30 días; 40 mensajes |
| uso_conversaciones | session_id, codigo, mensajes | 10 mensajes por conversación |
| datos_del_dia | fecha | una fila: día de los datos sintéticos |
| uso_diario | fecha, mensajes | tope de 120 mensajes al día |
