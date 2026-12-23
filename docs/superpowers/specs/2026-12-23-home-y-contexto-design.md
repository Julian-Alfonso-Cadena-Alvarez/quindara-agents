# Home, fichas de contexto y diagrama con orquestador

Estado: **aprobado** el 2026-12-23. Fecha: 2026-12-23.

## Para qué

Que un reclutador o entrevistador entienda el proyecto completo y pueda comprobar que los agentes son
reales: qué hay detrás de cada persona, con qué reglas responde el agente y por qué se eligió ese agente.

## Lo que pidió el usuario

- Un home que explique todo el proyecto.
- En cada conversación, el contexto de la persona: créditos, saldos, mora y más.
- Lineamientos de crédito visibles, también para el agente de la fase 2.
- Con el orquestador, un diagrama con las otras opciones y el motivo de la elección.
- El repositorio será público, **pero aún no**.

## Límites

- No incluye chat en vivo público (fase 3) ni hacer público el repositorio.
- La página nunca dice que una grabación es en vivo, ni que existe un agente que todavía no funciona.
- Ninguna cifra de un cliente se escribe a mano en la página.

## Entrega A: home y fichas (antes de la fase 2)

### Páginas

| Ruta | Contenido |
|---|---|
| `/` | Home |
| `/demo` | La demo actual, con las fichas |

El menú tiene dos enlaces: Inicio y Demo. SC-001 se mide desde que se abre `/demo`. Esto cambia SC-001 y
el escenario 1 de la historia 1 en `spec.md`.

### Home, en este orden

1. **Qué es**, en una frase, y el botón "Ver la demo".
2. **Qué resuelve**: preguntas de clientes respondidas con datos de la base y no con la memoria del modelo.
3. **Cómo funciona**: diagrama del recorrido de una pregunta.
4. **Agentes**: Estado de cuenta, "disponible"; Orquestador, Atención al cliente, Cobranza y Talento
   Humano, "en construcción".
5. **Cómo comprobar que es real**: fecha y modelo de cada grabación, enlace al archivo original de la
   grabación, y la ficha para comparar cada cifra. Aclara que son conversaciones reales grabadas.
6. **Seguridad**: identidad desde la sesión, filtros de entrada y de salida. Enlaza las dos negativas grabadas.
7. **Resultados**: evaluación con el modelo real, con número de casos, modelo y fecha.
8. **Tecnologías** y qué hace cada una.

"Ver el código" no aparece hasta que el repositorio sea público; se activa con un solo valor.

### Ficha de la persona

- Siempre visible, encima de la conversación: nombre, número de créditos, saldo total y mora.
- Al desplegarla, por crédito: producto, número, monto, tasa, plazo, cuotas pagadas y pendientes, saldo,
  valor vencido, desde cuándo, días de mora y próxima cuota. Después, los últimos 3 pagos.
- Indica la fecha de los datos y que la persona es ficticia.
- En celular queda plegada para no alejar el chat.

### De dónde salen los datos

`record.py` agrega a cada grabación un campo opcional `contexto`, calculado con las mismas funciones que
usan las herramientas del agente y con la fecha de la grabación. Para las tres grabaciones publicadas, un
comando agrega solo la ficha, sin cambiar la conversación aprobada. Una grabación sin `contexto` se
reproduce igual, sin ficha.

## Entrega B: dentro de la fase 2 (T020–T024)

### Lineamientos de crédito (T020)

- Documentos ficticios en `data/docs/`: requisitos, montos, tasas, plazos, mora y acuerdos. El usuario
  aprueba el contenido antes de indexarlo.
- Página `/lineamientos`, generada de **esos mismos archivos**.
- Atención al cliente cita la sección usada y la cita enlaza a esa sección (T021).

### Diagrama con orquestador (T022 y T024)

- Entre el filtro y los agentes aparece el Orquestador, con todos los agentes que podía elegir en ese canal.
  El elegido se resalta y los demás dicen "no elegido".
- Muestra un motivo de una frase, que el orquestador entrega junto con su decisión. Va en un evento nuevo,
  que se agrega a `contracts/api.md`, y queda en la grabación.
- La página lo presenta como "motivo que dio el orquestador", sin afirmar que sea todo su razonamiento.
- Si ningún agente aplica, muestra que se ofreció un asesor.
- Atención al cliente también tendrá conversaciones de mínimo 5 preguntas y 5 respuestas, con su ficha.

## Alternativas consideradas

| Tema | Elegida | Descartada y por qué |
|---|---|---|
| Home | Página aparte | Todo en una sola página: el chat competiría con la explicación |
| Datos de la ficha | Los saca la grabadora | Escribirlos en la página: se desactualizan y serían datos quemados |
| Lineamientos | Los mismos archivos que lee el agente | Texto aparte: podría contradecir al agente |
| Rutas | Código propio pequeño | Librería de rutas: una dependencia más para tres páginas |

## Cómo se valida

- Una prueba compara las fichas con las cifras de la base.
- Pruebas de rutas, recarga directa en `/demo`, ficha y grabación sin ficha.
- Navegador a 1280 y 390 px, sin errores de consola. Primer intercambio en menos de 10 s desde `/demo`.
- El usuario ve capturas antes del commit de la página y aprueba antes de publicar.
