# Análisis de consistencia (speckit-analyze), 2026-12-20

| ID | Tipo | Severidad | Hallazgo | Acción |
|---|---|---|---|---|
| A1 | Cobertura | Alta | FR-008 pedía historial y certificado, pero no había tarea | T014 ampliada |
| A2 | Cobertura | Alta | FR-014 (inyección de prompt) sin tarea de guardrail | T010b agregada |
| A3 | Cobertura | Media | FR-002 pide grabar un ataque bloqueado; ninguna tarea lo grababa | T031 ampliada |
| A4 | Inconsistencia | Media | El diagrama muestra "servidor MCP" desde el inicio, pero MCP llega en la fase de pulido | Corregir etiqueta del diagrama |
| A5 | Ambigüedad | Media | La regla de la Ley 2300 aplica a contactos salientes, no a chats que inicia el cliente | Precisado en FR-010 y en el plan |
| A6 | Alcance | Media | Una spec cubre 6 historias; demasiado para un solo feature | Abrir un feature por historia al implementar |
| A7 | Riesgo | Baja | La capa gratis del modelo puede responder sin cupo antes del tope propio | Evento `sin_cupo` con motivo `proveedor` |
| A8 | Constitución | — | Sin violaciones en los 8 principios | — |

Cobertura: 15 de 15 requisitos funcionales con al menos una tarea después de los ajustes.
