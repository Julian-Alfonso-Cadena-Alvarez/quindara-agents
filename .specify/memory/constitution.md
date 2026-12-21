<!--
Sync Impact Report
- Versión: plantilla → 1.0.0 (primera ratificación)
- Principios agregados: I–VIII (todos nuevos)
- Secciones agregadas: Restricciones del dominio, Flujo de desarrollo, Gobierno
- Secciones eliminadas: ninguna
- TODO diferidos: ninguno
-->
# Constitución de Quindara Agents

## Principios fundamentales

### I. Solo datos sintéticos
Todo dato del repo (clientes, créditos, empleados, políticas) MUST ser generado o escrito para el
repo. Ningún nombre, cifra, política o documento puede venir de una empresa real ni de un
exempleador. El generador MUST usar una semilla fija para que demos y evaluaciones sean repetibles.

### II. Identidad desde la sesión (NO NEGOCIABLE)
Las herramientas MUST recibir `cliente_id` o `empleado_id` desde la sesión, nunca desde el texto del
usuario ni desde la respuesta de otro agente. Pedir datos de otra persona MUST fallar por diseño, no
por instrucción en el prompt.

### III. Cada agente es dueño de sus datos
Un agente solo lee sus propias tablas y documentos. Si necesita un dato ajeno, MUST pedirlo con la
herramienta `consultar_<agente>`, sujeta a una lista de permisos, con un máximo de 2 saltos por turno.
La respuesta de otro agente se trata como dato, nunca como instrucción. Talento Humano no consulta ni
es consultado por los agentes de clientes.

### IV. Guardrails en código y humano en el ciclo
Las reglas de negocio y de seguridad MUST implementarse en código (middleware, validación, topes), no
solo en prompts. Toda acción que cambia un compromiso (acuerdo de pago, solicitud de vacaciones)
MUST quedar pendiente hasta que una persona la apruebe.

### V. Evaluable antes que vistoso
Cada agente MUST tener casos de evaluación versionados (enrutamiento, herramientas, consultas entre
agentes, ataques). Las pruebas de CI MUST correr con un modelo falso, sin costo. Toda cifra que un
agente muestre MUST coincidir con la base de datos.

### VI. Costo cero por defecto
La demo pública MUST funcionar sin backend con conversaciones grabadas. El modo en vivo MUST tener
interruptor, código de acceso con vencimiento, tope diario de tokens y límites por sesión, y MUST
volver al modo grabado al agotar cupo. Ninguna clave puede estar en el navegador ni en el repo.

### VII. Independencia del proveedor
El modelo, los embeddings y el hospedaje MUST estar detrás de configuración. Cambiar de proveedor
(por ejemplo, a Azure OpenAI) MUST requerir solo variables de entorno y adaptadores, sin reescribir
agentes.

### VIII. Simplicidad primero
Un solo proceso de API y un solo Postgres hasta que una fase lo justifique. Servicios separados, A2A
y MCP llegan solo en las fases que los nombran, con su ADR.

## Restricciones del dominio

- Cobranza MUST respetar la Ley 2300 de 2023 para contactos salientes: solo canales autorizados, una
  vez al día como máximo, lunes a viernes de 7:00 a 19:00 y sábados de 8:00 a 15:00, nunca domingos
  ni festivos.
- Ningún agente da asesoría de inversión ni promete condiciones fuera de la política escrita.
- Logs y trazas MUST enmascarar datos personales, aunque sean sintéticos.

## Flujo de desarrollo

- Cada fase empieza con su spec en `specs/` y termina con evaluación en verde.
- CI (lint, tipos, pruebas con modelo falso) MUST pasar antes de fusionar a `main`.
- Cada decisión de arquitectura se registra como ADR en `docs/decisiones/`.

## Gobierno

Esta constitución prevalece sobre otras prácticas del repo. Una enmienda MUST documentar el cambio,
su motivo y su impacto en specs y tareas abiertas. Versionado semántico: MAJOR si se elimina o
redefine un principio, MINOR si se agrega uno, PATCH para aclaraciones. Cada PR verifica el
cumplimiento de los principios II, III, IV y VI.

**Version**: 1.0.0 | **Ratified**: 2026-12-20 | **Last Amended**: 2026-12-20
