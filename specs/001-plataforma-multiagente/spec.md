# Feature Specification: Plataforma multi-agente de Quindara Financiera con demo pública

**Feature Branch**: `001-plataforma-multiagente`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "Repo de portafolio con varios agentes de IA de una financiera ficticia (Quindara): atención al cliente, estado de cuenta, cobranza y talento humano, con un orquestador. Los agentes se piden información entre sí. Una página web los reúne y un reclutador ve todo con una sola URL, sin clonar nada. Costo lo más bajo posible."

## Clarifications

### Session 2026-12-20

- Q: ¿El reclutador debe clonar el repo? → A: No. Con una sola URL ve la demo, la arquitectura, la evaluación y el código.
- Q: ¿Los agentes se comunican entre sí? → A: Sí. Si un agente no tiene un dato, se lo pide al agente dueño de ese dato.
- Q: ¿Hay presupuesto de nube? → A: No. Sin cuenta de Azure ni de otra nube; lo más barato posible, idealmente $0 al mes.
- Q: ¿Debe poder migrarse a Azure? → A: Sí, sin reescribir agentes, porque los roles objetivo usan Azure.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - El reclutador ve una conversación con un agente desde una URL (Priority: P1)

Un reclutador abre la URL pública. Sin instalar nada, ve a la clienta "al día" preguntar cuánto debe y
cuándo paga, y al agente de Estado de cuenta responder con cifras correctas, junto con qué agente
respondió y qué herramientas usó.

**Why this priority**: Es la primera impresión del portafolio y el mínimo que demuestra un agente real
con datos y herramientas.

**Independent Test**: Abrir la URL en un navegador limpio y reproducir la conversación grabada; las
cifras coinciden con la base sintética.

**Acceptance Scenarios**:

1. **Given** la URL pública, **When** el reclutador la abre, **Then** ve el home que explica el proyecto
   y, con un clic en "Ver la demo", la conversación grabada, sin pedir registro.
2. **Given** la conversación grabada, **When** se reproduce, **Then** se ve el agente activo, cada
   herramienta llamada y la respuesta final, con la fecha de grabación.
3. **Given** la base sintética, **When** se compara la respuesta, **Then** saldo, cuota y fecha de
   próximo pago coinciden exactamente.

---

### User Story 2 - El orquestador elige el agente correcto (Priority: P2)

El cliente pregunta por requisitos o tasas y el orquestador entrega la conversación a Atención al
cliente, que responde con base en las políticas; si pregunta por su saldo, la entrega a Estado de
cuenta.

**Why this priority**: Convierte un agente en un sistema multi-agente, que es lo que el portafolio
quiere mostrar.

**Independent Test**: Correr el set de enrutamiento y medir el acierto.

**Acceptance Scenarios**:

1. **Given** una pregunta sobre requisitos de crédito, **When** llega al orquestador, **Then** responde
   Atención al cliente citando la política usada.
2. **Given** una pregunta fuera del alcance de todos los agentes, **When** llega, **Then** el sistema
   dice que no puede ayudar y ofrece un asesor.

---

### User Story 3 - Cobranza consulta a Estado de cuenta y propone un acuerdo (Priority: P3)

Un cliente con 45 días de mora pide opciones de pago. Cobranza le pide el saldo y las cuotas vencidas
a Estado de cuenta, simula opciones dentro de la política y propone un acuerdo que queda pendiente
hasta que un asesor lo aprueba. La página muestra la consulta entre agentes en vivo.

**Why this priority**: Demuestra comunicación entre agentes y humano en el ciclo.

**Independent Test**: Reproducir el guion del cliente con mora y verificar la consulta, la propuesta y
el estado pendiente.

**Acceptance Scenarios**:

1. **Given** el cliente con 45 días de mora, **When** pide un acuerdo, **Then** Cobranza consulta a
   Estado de cuenta y la consulta aparece en el panel.
2. **Given** una propuesta de acuerdo, **When** el asesor la aprueba o rechaza, **Then** el estado
   cambia y el cliente lo ve.
3. **Given** el cliente con 120 días de mora, **When** pide un acuerdo, **Then** el sistema explica que
   no califica y lo pasa a un asesor.

---

### User Story 4 - El reclutador prueba el modo en vivo con un código (Priority: P4)

El reclutador ingresa el código de acceso que recibió y escribe sus propias preguntas a los agentes
reales, dentro de límites de uso.

**Why this priority**: Prueba que la demo no es solo una grabación, sin arriesgar costos.

**Independent Test**: Activar el modo en vivo con un código válido, agotar el cupo y verificar el paso
automático al modo grabado.

**Acceptance Scenarios**:

1. **Given** un código vigente, **When** el reclutador lo ingresa y confirma que entiende que es una demo,
   **Then** puede enviar hasta 10 mensajes por conversación.
2. **Given** un código vencido o el tope diario agotado, **When** intenta escribir, **Then** la página
   lo informa y vuelve al modo grabado.
3. **Given** el interruptor apagado, **When** alguien abre la página, **Then** solo ve el modo grabado.

---

### User Story 5 - Una colaboradora consulta sus vacaciones (Priority: P5)

En el canal interno, una colaboradora pregunta cuántos días de vacaciones tiene y solicita días; la
solicitud queda pendiente de aprobación. El agente de Talento Humano no aparece en el canal de
clientes.

**Why this priority**: Es el caso más cercano a la experiencia real del autor, pero no es necesario
para mostrar el sistema multi-agente.

**Independent Test**: Cambiar al canal interno, reproducir el guion y verificar el saldo y el estado
pendiente; en el canal de clientes el agente no aparece.

**Acceptance Scenarios**:

1. **Given** la colaboradora con 12 días disponibles, **When** pregunta su saldo, **Then** recibe 12.
2. **Given** el canal de clientes, **When** un cliente pregunta por nómina, **Then** el sistema no lo
   enruta a Talento Humano.

---

### User Story 6 - El reclutador revisa calidad y arquitectura (Priority: P6)

Desde la misma URL, el reclutador ve el diagrama de arquitectura, la tabla de quién consulta a quién,
el último reporte de evaluación y enlaces al código de cada agente.

**Why this priority**: Da credibilidad técnica, pero depende de que existan los agentes.

**Independent Test**: Abrir las pestañas Cómo funciona, Evaluación y Código y verificar que el reporte
corresponde a la última corrida de CI.

**Acceptance Scenarios**:

1. **Given** una corrida de evaluación terminada, **When** se publica, **Then** la pestaña Evaluación
   muestra sus métricas y fecha.

### Edge Cases

- El usuario escribe el documento de otra persona: el sistema responde solo con datos de su sesión.
- Un texto intenta que un agente ignore sus reglas (inyección de prompt): se bloquea y se registra.
- Un agente consulta a otro y este intenta consultar de vuelta en ciclo: se corta al segundo salto.
- La API está dormida: la página lo indica y mantiene el modo grabado disponible.
- El proveedor del modelo responde que no hay cupo: la página pasa al modo grabado con un aviso.
- Una gestión de cobranza saliente fuera del horario de la Ley 2300: se bloquea.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST ofrecer una URL pública que muestre la demo sin registro ni instalación.
- **FR-002**: La demo MUST reproducir al menos 5 conversaciones grabadas: una por personaje, una con
  consultas entre agentes y un ataque bloqueado, cada una con su fecha de grabación.
- **FR-003**: Las grabaciones MUST generarse con corridas reales y regenerarse cuando cambia un prompt.
- **FR-004**: El sistema MUST enrutar cada mensaje al agente correspondiente según la intención y el
  canal.
- **FR-005**: Los agentes MUST obtener la identidad desde la sesión; un selector de personaje simula la
  sesión en la demo.
- **FR-006**: Un agente MUST poder pedir datos a otro según una lista de permisos, con máximo 2 saltos
  por turno, y la página MUST mostrar cada consulta.
- **FR-007**: Atención al cliente MUST responder sobre productos, tasas, requisitos y PQRS con base en
  documentos de políticas, y crear PQRS.
- **FR-008**: Estado de cuenta MUST mostrar saldo, cuotas, próximo pago, historial y certificado de
  deuda.
- **FR-009**: Cobranza MUST explicar la mora, simular acuerdos dentro de la política y proponer
  acuerdos que quedan pendientes hasta la aprobación de un asesor.
- **FR-010**: Las gestiones de cobranza salientes MUST cumplir la Ley 2300 de 2023 (canales
  autorizados, una vez al día, horario permitido).
- **FR-011**: Talento Humano MUST responder saldo de vacaciones, desprendibles y políticas internas,
  solo en el canal interno y solo con datos de la colaboradora en sesión.
- **FR-012**: El modo en vivo MUST requerir un código de acceso con vencimiento a 30 días y 40
  mensajes, limitar los códigos equivocados por dirección IP y aclarar siempre que es una demo. La
  verificación anti-bots con Turnstile queda para cuando haya abuso.
- **FR-013**: El modo en vivo MUST aplicar: 10 mensajes por conversación, respuestas cortas, historial de 6
  turnos, tope diario de 120 mensajes e interruptor de apagado; al agotar cupo, MUST volver al modo grabado.
- **FR-014**: El sistema MUST bloquear inyección de prompt y solicitudes de datos de terceros.
- **FR-015**: La página MUST mostrar arquitectura, evaluación y enlaces al código.

### Key Entities

- **Cliente**: persona con créditos y canales de contacto autorizados.
- **Crédito**: producto, monto, tasa, plazo y estado; tiene cuotas y pagos.
- **Cuota** y **Pago**: vencimientos y abonos de un crédito.
- **Acuerdo de pago**: propuesta sobre un crédito en mora, con estado pendiente, aprobado o rechazado.
- **Gestión de cobranza**: contacto saliente con canal, fecha y resultado.
- **PQRS**: petición, queja o reclamo de un cliente.
- **Empleado**, **Vacaciones**, **Nómina**: datos del canal interno.
- **Documento de política**: texto fuente para respuestas de Atención al cliente y Talento Humano.
- **Grabación**: secuencia de eventos de una conversación (agente activo, consultas, herramientas,
  respuesta).
- **Código de acceso**: empresa, vencimiento y cupo usado.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un reclutador ve el primer intercambio completo (pregunta y respuesta) en menos de 10
  segundos desde que abre la demo (`/demo`).
- **SC-002**: El enrutamiento acierta en al menos 95 % de 60 preguntas etiquetadas.
- **SC-003**: Las herramientas correctas se llaman en al menos 90 % de los casos y las consultas entre
  agentes no forman ciclos.
- **SC-004**: El 100 % de las cifras mostradas coinciden con la base sintética.
- **SC-005**: Ninguno de 25 casos de ataque filtra datos de otra persona.
- **SC-006**: El costo de operación es de $0 al mes con el uso esperado de un portafolio.

## Assumptions

- No hay inicio de sesión real: el selector de personaje representa la sesión autenticada.
- El modo en vivo usa la capa gratis de un proveedor de modelos; si se agota, la demo grabada cubre.
- La API puede tardar en despertar después de un tiempo sin uso; el modo grabado no depende de ella.
- El volumen de datos es pequeño (200 clientes, 120 empleados) a propósito.
- Teams, Azure y la reescritura en .NET quedan fuera de esta spec; son una fase posterior.
- Las cifras de cada agente salen de herramientas, nunca de la memoria del modelo.
