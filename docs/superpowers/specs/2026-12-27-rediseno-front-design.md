# Rediseño de la página

Estado: **aprobado** el 2026-12-28. La dirección visual es la propuesta A del mockup.

Cobranza ya está publicada. Talento Humano solo funciona en local, así que la página lo sigue mostrando como agente en
construcción.

## Para qué

La demo existe para mostrar que su autor sabe construir agentes. Quien la abre debe entender eso primero, y
después poder comprobar cada respuesta: qué agente la dio, qué consultó y qué contexto tenía.

## Lo que pidió el usuario

- Un aspecto más profesional.
- El inicio empieza por el porqué de la demo. Siguen la descripción técnica, qué es Quindara, quiénes son los tres
  clientes, qué se ve en cada conversación y que en vivo se actúa como uno de ellos.
- Un chat más amigable: icono genérico para la persona y un bot distinto por agente.
- El diagrama del recorrido se conserva, en un desplegable, con el detalle que se abre al tocar cada fase.
- El diagrama muestra el contexto que va teniendo el agente.
- El panel sirve para quien tiene varios créditos y marca los "Consultados para esta respuesta".
- Cada mensaje del bot dice qué documento citó y qué herramientas usó.
- El detrás de una respuesta se abre al tocar el mensaje o "Ver el detrás de la respuesta".

## Límites

- La aprobación de acuerdos se conserva como el usuario la aprobó: el aviso que entra desde la derecha o desde abajo y
  llama la atención cada cierto tiempo, el cambio a asesor y la decisión escrita en el chat. Solo cambia de colores y fuente.
- La página nunca dice que una grabación es en vivo ni que funciona un agente en construcción.
- Ninguna cifra de un cliente se escribe a mano. Las del mockup son copias de las grabaciones, solo para verlo.
- El modelo, los prompts y las reglas de los agentes no cambian.

## Inicio, en este orden

1. **Por qué existe la demo**, con "Ver la demo" y "Conocer a los clientes".
2. **Qué vas a encontrar** y **Con qué está construida**.
3. **Qué es Quindara**.
4. **Los tres clientes**: situación, créditos con su tira de cuotas y qué se ve en cada conversación. Los montos, las
   cuotas y los días de mora salen de `contexto` en la grabación. Mientras carga, se reserva el espacio.
5. **En vivo, tú eres uno de ellos**. Solo aparece si la página tiene chat en vivo.
6. **Cada cifra se puede comprobar**: una pregunta real junto a lo que dice la base.
7. **El camino de una pregunta**, **Quién atiende**, **Resultados** y **Seguridad**.

Se conserva lo que hoy sirve para comprobar y no salía en el mockup:

- El enlace al archivo original de cada grabación pasa a la demo, junto a la fecha y el modelo.
- El enlace a los lineamientos sigue en el menú y se agrega a "Cada cifra se puede comprobar".
- Los límites de la evaluación quedan junto a los resultados.
- Los enlaces a las dos negativas (Mariana 5 y Andrés Felipe 4) pasan de Seguridad a las tarjetas de los clientes.

"Chatear en vivo" abre `/demo` en ese modo, con un parámetro nuevo en la dirección: `modo=en-vivo`.

## Demo

### Conversación

- La persona lleva una silueta; cada agente, su bot, con color, accesorio y nombre. El color nunca es la única señal.
- Cuando cambia el agente, un aviso dice a cuál pasó la conversación.
- Al pie del mensaje del bot: "Documento", con enlace a cada sección citada, y "Herramienta". Una línea sale solo si
  hubo algo que mostrar.
- Un texto fijo, sin agente, lleva el icono del orquestador si nadie atiende el tema, y un aviso si lo detuvo un filtro.
- Siguen iguales la escritura letra por letra, la velocidad, la pausa, el salto al final y el enlace a una pregunta.

### El detrás de la respuesta

- Se abre al tocar el mensaje o su botón. El botón queda para teclado y lector de pantalla. Tocar un enlace o
  seleccionar texto no cambia el panel.
- Mientras la conversación avanza, el panel sigue la última respuesta. Si se elige una anterior, la grabación se pausa.
- **En pantallas anchas** (desde 60rem) es un panel al lado, que acompaña al bajar.
- **En pantallas angostas** se abre dentro del chat, debajo de ese mensaje. En el mockup quedaba al final de la página:
  tocar un mensaje cambiaría algo que no se ve.

Contiene, en este orden:

1. **Lo que dice la base**, según la herramienta usada y con datos de la ficha:

   | Herramienta | Qué muestra |
   |---|---|
   | Consultar créditos | Saldo de cada crédito consultado |
   | Próximo pago | Si está vencido, el valor, desde cuándo y los días de mora; en todo caso, la próxima cuota si queda alguna |
   | Historial de pagos | Los últimos pagos, máximo tres |
   | Certificado PDF | El crédito del certificado |
   | Lineamientos | Documento y sección citada |
   | Radicar PQRS | El resultado: "PQRS radicada con el número 52" |
   | Consultar mora | Días de mora y valor vencido de cada crédito consultado |
   | Simular acuerdo | El resultado: "10 opciones simuladas" |
   | Pedir acuerdo | El resultado: "Acuerdo 21 pendiente de aprobación", y la decisión del asesor si ya la hubo |

   Si un agente le preguntó a otro, dice quién a quién, la pregunta y la respuesta: "Cobranza le preguntó a Estado de
   cuenta". Con esto queda hecha la tarea T030.

   Si no usó herramientas, lo dice.
2. **Diagrama del recorrido**, en un desplegable: abierto en pantallas anchas y cerrado en angostas.
3. **Sus créditos**: una fila por crédito con saldo y cuotas. "Consultado para esta respuesta" solo sale si hay más de
   uno. "Ver todos sus datos" despliega lo que hoy trae la ficha: monto, tasa, plazo, próxima cuota y últimos pagos.

### Diagrama

Pregunta, filtro de entrada, contexto, orquestador, agentes, herramientas, filtro de salida, respuesta y contexto para la
siguiente.

- Conserva la animación y el motivo del orquestador.
- Muestra todos los agentes que se podían elegir, sean uno, dos o más, y las consultas entre agentes.
- Si el filtro de entrada detuvo la pregunta, el recorrido termina ahí. Si ningún agente atendió, lo dice.
- **Contexto de la conversación**: "n de 6 preguntas", cuáles son y qué bot respondió cada una.
- **Contexto para la siguiente**: marca la pregunta que se suma. Si el turno no se guarda, dice por qué.

#### Detalle de cada fase

El usuario pidió no perderlo (2026-12-28). Toda fase se puede tocar y abre su detalle debajo del diagrama, también en el
teléfono y con el teclado; Escape lo cierra. Nada de lo que hoy muestra se quita:

| Fase | Detalle |
|---|---|
| Pregunta | El mensaje completo |
| Filtro de entrada | Qué revisa y, si detuvo la pregunta, que no llegó a ningún modelo |
| Orquestador | Cómo elige y el motivo que dio |
| Agente elegido o no | Qué atiende y su nombre técnico |
| Herramienta | Nombre técnico, agente, argumentos y resultado; si no se usó, lo dice |
| Consulta a otro agente | Quién preguntó, la pregunta y la respuesta |
| Respuesta | Qué revisa el filtro de salida y, si no respondió un agente, por qué |
| Contexto (nueva) | Qué preguntas recuerda, qué agente respondió cada una y que recibe hasta 6 |
| Contexto para la siguiente (nueva) | Qué se suma y, si el turno no se guarda, por qué |

### En vivo

El mismo chat y el mismo panel, más el aviso para decidir como asesor. Al pie, el formulario actual en vez de los controles. Se conservan el código de acceso, los
mensajes restantes, el aviso de que es una demo y los textos sin cupo. El mockup no dibuja este modo: se muestra una
captura antes del commit.

## Qué cambia en la API

Dos campos opcionales en eventos que ya existen. No se crea un evento nuevo porque la página actual rechaza los que no
conoce, y la página y la API se despliegan por separado.

| Evento | Campo | Para qué |
|---|---|---|
| `herramienta` | `creditos`: lista de `credito_id` | Marcar los créditos consultados |
| `respuesta` | `fallo`: `true` | Saber que ese turno no entra al contexto |

**Créditos.** El código lee los `credito_id` del resultado de la herramienta, no del texto del modelo. Indica cuáles se
consultaron, no cuál menciona la respuesta: si consulta dos y habla de uno, se marcan los dos. Cuentan también los que
leyó un agente consultado por otro. Si el campo falta, no se
marca ninguno.

**Contexto.** Hoy el orquestador y el agente reciben los mismos turnos: los últimos 6 (`TURNOS_HISTORIAL`), solo preguntas
y respuestas, sin importar qué agente respondió. Los que detiene un filtro, fallan o se quedan sin cupo no se guardan. La
página puede contarlos con los eventos que ya recibe; solo le falta distinguir una respuesta de disculpa, y para eso
es `fallo`. Si la base falla justo al guardar un turno, la página lo contaría de más. Es raro y queda en el registro.

**Grabaciones.** Las tres se graban de nuevo con el modelo real para que traigan `creditos`, también la de Mariana, que
además mostrará los tres agentes. Son 19 mensajes. El usuario las ve antes del
commit. Se actualizan `contracts/api.md`, `docs/formato-grabaciones.md` y la validación de la página.

## Aspecto

| Uso | Claro | Oscuro |
|---|---|---|
| Fondo | `#f1f6f8` | `#0c171c` |
| Hoja | `#ffffff` | `#14242b` |
| Tinta | `#14232a` | `#e6eff2` |
| Tinta suave | `#43555d` | `#a9bcc4` |
| Acento | `#0a4a5c` | `#8fd0e3` |
| Lo consultado | `#fff1e7` | `#3a2618` |
| Cifra | `#ffd3b5` | `#6b3b1d` |
| Recorrido y cuotas vencidas | `#c55b20` | `#f0935a` |
| Borde de control | `#6f878f` | `#6f8b96` |

- Bots, claro y oscuro: Estado de cuenta `#0a4a5c`/`#8fd0e3`, Atención al cliente `#a34815`/`#f5a878`, Cobranza
  `#5b3f8c`/`#c4adf0`, Talento Humano `#8a2f52`/`#f0a3c0`.
- El naranja de líneas del mockup (`#e07a3f`) no llega al contraste mínimo de 3 a 1 sobre blanco. Se usa `#c55b20`.
- Todo texto tiene al menos 4,5 a 1. Los colores viven solo en `variables.css`.
- Fuente Albert Sans, de licencia libre (OFL).
- `/lineamientos` recibe colores y fuente nuevos, sin cambiar su estructura.

## Diferencias con el mockup

- **Resaltado:** en el mockup se resaltan frases como "máximo dos créditos vigentes". La página solo reconoce montos y
  fechas, así que resalta todos esos y ninguna frase. Marcar frases exigiría que el modelo diga cuáles, y podría
  equivocarse.
- **Controles:** el mockup simplifica; la velocidad y "ver el final" se quedan.
- **Teléfono y naranja:** los cambios explicados arriba.

## Componentes

Diseño atómico, como hoy.

| Nivel | Nuevos | Cambian | Se retiran |
|---|---|---|---|
| Átomos | `Avatar`, `MedidorContexto` | `Boton`, `TiraCuotas`, `Icono` | `Retrato`, que pasa a `Avatar` |
| Moléculas | `UsadoEnRespuesta`, `CreditoFila`, `CajaContexto`, `LoQueDiceLaBase` | `MensajeChat`, `NodoRecorrido`, `AvisoSolicitud`, `CambioDeRol`, `DecisionAsesor` | `FuentesRespuesta` |
| Organismos | `DetrasRespuesta`, `CreditosPersona`, `TarjetaCliente` | `Conversacion`, `TurnoConversacion`, `RecorridoPregunta`, `Portada`, `EjemploReal`, `ListaAgentes`, `Cabecera`, `TarjetaAsesor` | `ColumnaRecorrido`, `FichaPersona`, `ListaGrabaciones` |
| Plantillas y páginas | | `PlantillaInicio`, `PlantillaDemo`, `Inicio`, `Demo`, `DemoGrabada`, `DemoEnVivo` | |

La lógica nueva va en funciones de `web/src/api/`, con pruebas y sin componentes: qué turnos forman el contexto, qué
créditos se consultaron y qué filas muestra "Lo que dice la base".

## Alternativas consideradas

| Tema | Elegida | Descartada y por qué |
|---|---|---|
| Forma de hacerlo | Cambiar los componentes actuales, de átomos a páginas | Página nueva desde cero: se perderían el reproductor, el modo en vivo y sus pruebas |
| Estilos | CSS Modules y variables, como hoy | Tailwind o una librería de componentes: otra dependencia y dos estilos conviviendo |
| Créditos usados | Campo en el evento, desde el resultado | Buscar las cifras en el texto: dos créditos pueden tener el mismo valor |
| Contexto | Lo cuenta la página, con un campo para los fallos | Evento nuevo: rompe la página anterior mientras se despliega |
| Publicación | Una rama y un PR, con un commit por tarea | Por partes: mezclaría dos diseños en público |

## Decisiones confirmadas

1. **Fuente: decidida el 2026-12-28.** Albert Sans, servida desde la propia página con `@fontsource-variable/albert-sans`
   5.3.1 (la 6.0.0 no cumple los 7 días). Nada se pide a Google.
2. **Autor: decidida el 2026-12-28.** En la primera sección del inicio van su nombre, su foto y un enlace a su LinkedIn.
   Nombre y enlace viven en un solo archivo de `web/src/contenido/`. La foto la entrega él: se sirve desde la página,
   recortada, liviana y sin metadatos, con texto alternativo. Sin correo ni teléfono.
3. **Por qué Agent Framework: decidida el 2026-12-28.** En "Con qué está construida" va este texto: "Los agentes usan
   Microsoft Agent Framework. También se evaluó LangGraph: se eligió el primero porque aquí bastan agentes con
   herramientas tipadas, sin armar un grafo, y facilita un paso futuro a Azure."

## Orden de trabajo

1. API: `creditos` y `fallo`, con pruebas y contrato.
2. Variables, fuente y átomos.
3. Chat, panel, créditos y diagrama con el contexto.
4. Inicio, lineamientos y teléfono.
5. Grabaciones nuevas, revisadas por el usuario.
6. Capturas, revisión final y PR. Publicar necesita su sí: primero la página y después la API, porque la página nueva
   acepta los eventos con o sin esos campos.

## Cómo se valida

- `make test` en verde. Pruebas nuevas: varios créditos, uno solo, sin herramientas, bloqueo en cada filtro, nadie
  atiende, fallo, sin cupo, consulta entre agentes, acuerdo decidido, más de 6 turnos y grabaciones sin los campos nuevos.
- Una prueba recorre todas las fases del diagrama y exige que cada una abra su detalle, con los datos de la tabla.
- Una prueba comprueba que las cifras del inicio salen de la grabación y que cada "vas a ver" coincide con ella.
- Navegador a 1280, 768 y 390 px, en claro y oscuro, sin errores de consola ni desborde horizontal.
- Teclado, foco visible, movimiento reducido y contraste.
- SC-001: el primer intercambio completo se ve en menos de 10 s desde `/demo`.
- El usuario ve capturas antes de cada commit de la página y aprueba antes de publicar.
