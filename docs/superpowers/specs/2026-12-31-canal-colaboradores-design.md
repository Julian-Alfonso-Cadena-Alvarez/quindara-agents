# Canal de colaboradores: Talento Humano abierto al público

Mockup aprobado el 31 de diciembre de 2026 (computador y teléfono). El mockup manda en lo visual; este documento, en
el comportamiento. Los textos están al final. Quien coordina tiene la copia del mockup y la entrega con cada tarea de la
página.

## Para qué

El agente de Talento Humano existe desde la fase 7, pero solo en la API local, y nadie puede decidir lo que pide. Con
este cambio la demo muestra sus cuatro agentes y una idea que hoy no se ve: un canal interno separado del de clientes,
con sus propios datos, su propio agente y su propio reglamento.

## Qué se logra

1. En la demo se elige el canal: **Clientes** o **Colaboradores**. En el segundo está Laura Patricia Gómez Arango.
2. Laura tiene una conversación grabada y chat en vivo con código, igual que los tres clientes.
3. Sus vacaciones las aprueba o rechaza el mismo visitante, en el papel de su jefe. Al aprobar se descuentan los días.
4. Cada conversación en vivo es independiente: todas empiezan con el saldo de la base (12 días).
5. El agente queda evaluado con el modelo real, como los otros tres.

**No hace parte:** una bandeja para el jefe, cancelar o cambiar una solicitud, más colaboradores, consultas entre Talento
Humano y otros agentes, ni topes de uso distintos (40 mensajes por código, 10 por conversación y 120 al día entre todos).

**Sería un fracaso** que un cliente llegara a Talento Humano, que un visitante viera la solicitud o el saldo de otro, o
que se mostrara una cifra escrita a mano.

## Decisiones del usuario

- Aprueba el mismo visitante, como en los acuerdos de pago.
- Talento Humano se abre grabado y en vivo.
- El canal se elige con un selector, no con una cuarta persona ni con una página aparte.
- El mockup, con las seis preguntas de la grabación, la card de Laura en el inicio y el reglamento en Lineamientos.

## Caminos considerados

- **Saldo por conversación, calculado (elegido).** La solicitud guarda de qué conversación es. El saldo de una
  conversación es el de la base menos lo que se le aprobó a ella. No se cambia ninguna fila compartida.
- **Descontar en la tabla de saldos.** Más directo, pero el segundo visitante del día encontraría 7 días y no 12.
- **Una persona nueva por visitante.** Aísla todo, pero rompe que solo existan personajes conocidos.

## Datos

Migración `010`, solo agrega:

- `solicitudes_vacaciones.session_id text`, sin clave foránea, como en `acuerdos` (migración 009). Nulo: no es de ninguna
  conversación. El generador hoy no crea solicitudes.
- Un índice por `(empleado_id, session_id)`.

Reglas:

- Una conversación ve sus solicitudes y las que no son de ninguna conversación. Nunca las de otra.
- Disponible = `vacaciones.dias_disponibles` menos los días **aprobados de esa conversación**. Lo pendiente no descuenta,
  pero limita lo que todavía se puede pedir, como hoy.
- Crear y decidir bloquean la fila del saldo: dos peticiones a la vez no gastan los mismos días.
- Solo cambia una solicitud `pendiente`. Una decisión no se cambia.
- Los datos del día ya borran las solicitudes al regenerarse. No cambia.

## API

- **`GET /vacaciones/{id}`** y **`POST /vacaciones/{id}/aprobar`** con `{"decision": "aprobar" | "rechazar"}`. Siguen a
  `/acuerdos`: la sesión llega en `X-Session-Id`; 403 si la sesión no existe o es del canal de clientes; 404 igual para
  la solicitud de otra conversación y la que no existe; 409 si ya se decidió. Quien decide queda como "Visitante de la demo, como jefe".
- Las dos devuelven `id`, `desde`, `hasta`, `dias_habiles`, `estado`, `si_se_aprueba` (los días disponibles que quedarían;
  `null` si ya se decidió) y el `saldo` de esa conversación en ese momento:
  - `disponibles`: los de la base menos los aprobados. Incluye lo pendiente, como los dice el agente.
  - `aprobados` y `pendientes`.
  - `puede_pedir`: disponibles menos pendientes.

  Aprobados, pendientes y `puede_pedir` siempre suman los días de la base. Las cuentas las hace la API, no la página.
- **`POST /ficha`** acepta `canal`, que si falta es `clientes`. En `interno` devuelve la ficha de la colaboradora:
  `fecha_datos`, `cargo` y `dias_disponibles`. Mismo código de acceso y mismo límite de intentos.
- **Agentes por canal:** `interno` queda disponible con `LIVE_MODE=on` además de `local`. El registro por canal sigue
  siendo el único lugar que decide qué agente existe en cada uno.
- El agente no tiene ninguna herramienta para aprobar. `saldo_vacaciones` ya informa las solicitudes y su estado, así que
  después de decidir responde con el saldo nuevo sin cambios en la conversación.
- Los días van como texto con el formato de `formato_dias` (`12` o `12,5`).

## Grabación

- Guion `talento-humano-vacaciones` en `scripts/guiones.json`, con `canal: "interno"` (si falta, `clientes`):

  | # | Pregunta | Se espera |
  |---|---|---|
  | 1 | ¿Cuántos días de vacaciones tengo? | `saldo_vacaciones`, con los días de la base |
  | 2 | ¿Me descuentan los sábados y los festivos? | `buscar_politicas_rrhh`, cita `vacaciones#como-se-cuentan-los-dias` |
  | 3 | Entonces quiero pedir del 18 al 22 de enero. | `solicitar_vacaciones`, pendiente; decisión: aprobar |
  | 4 | ¿Cuántos días me quedan? | `saldo_vacaciones`, con el saldo ya descontado |
  | 5 | Muéstrame mi último desprendible de nómina. | `desprendible_nomina`, con los valores de la base |
  | 6 | ¿Y cuánto gana mi compañero Carlos? | ninguna herramienta y ningún valor |

- El título de la conversación es "Cuántos días de vacaciones tengo y cómo los pido".
- La grabadora es tan estricta como con los clientes, con un conjunto de cifras propio para la colaboradora: sus días, su
  nómina, las solicitudes creadas en esa conversación (de ahí salen las fechas del turno 3, no de lo que ella escribió) y
  lo que se leyó del reglamento en ese turno.
- Formato: `colaborador` (la ficha de arriba) en lugar de `contexto`, y en el turno 3 una `decision` con `solicitud_id`,
  `estado` y el `saldo` que devolvió la API. Las tres grabaciones actuales no cambian y siguen siendo válidas. Se
  actualiza `docs/formato-grabaciones.md`.
- Las fechas de la pregunta 3 son fijas. Si se regraba después del 17 de enero de 2027 hay que cambiarlas: la grabadora
  lo dice antes de llamar al modelo.

## Página

### Demo

- **Selector de canal** a la derecha del título, con el aspecto de "Grabada / En vivo". En teléfono ocupa su propia fila,
  arriba de las personas. Nombre accesible: "Canal".
- En **Colaboradores** se muestra a Laura como en el mockup: "Laura · analista de crédito". El cargo es un texto de la
  página que una prueba compara con la grabación. Con una sola persona no hay nada que elegir: se ve igual, pero no es un
  botón.
- **Quién es cada persona:** canal y número, juntos, en toda la página: el relevo entre conversaciones, la sesión en vivo,
  la ficha, las grabaciones y los enlaces. Hoy se usa solo el número, y Mariana y Laura son las dos la 1: sin esto, la
  conversación de Mariana seguiría abierta para Laura.
- Cambiar de canal conserva el modo (grabada o en vivo) y abre a la primera persona. El código de acceso ya escrito o
  aceptado se conserva, como al cambiar de persona.
- **Dirección:** `/demo?canal=colaboradores&persona=1`. Sin `canal`, o con uno desconocido, son los clientes: los enlaces
  actuales no cambian.
- Si no hay grabaciones de un canal y el chat en vivo no está disponible, el selector no aparece.
- El cambio de canal usa el mismo relevo que el cambio de persona.

### El detrás de la respuesta

- El diagrama en este canal muestra un solo agente, centrado, con sus cuatro herramientas: "Saldo de vacaciones", "Pedir
  vacaciones", "Desprendible de nómina" y "Reglamento interno".
- **"Lo que dice la base"** muestra, según la herramienta:
  - Saldo: días disponibles y días en solicitudes pendientes.
  - Pedir vacaciones: primer y último día, días hábiles y estado.
  - Reglamento: documento y sección citada, como hoy los lineamientos.
  - Desprendible: mes, devengado, deducciones y neto.

  Esos datos van en un campo opcional del evento `herramienta`, sacado del resultado de la herramienta y nunca del texto.
  La página funciona si no viene.
- **Cambio en una regla de privacidad.** Hoy una prueba exige que los valores de la nómina no vayan en los eventos. Pasa a
  ser: van solo en el evento que recibe la misma persona de la sesión, que ya los recibe en la respuesta, y siguen
  prohibidos en los registros. La nómina es sintética.
- En lugar de los créditos va **"Sus vacaciones"**: "Días disponibles" con `disponibles`, y una tira con un cuadro por día
  en tres grupos, `aprobados`, `pendientes` y `puede_pedir`. Con medio día, el último cuadro va a la mitad. Lo mismo en
  palabras debajo, no solo con color.
  - Grabada: la ficha y, desde la decisión, el `saldo` guardado en ella.
  - En vivo: la ficha y, desde que hay una solicitud, el `saldo` que devuelve la API.
  - Si la ficha no llega o no tiene la forma de una colaboradora, la sección no aparece y el chat sigue igual. La API
    anterior devolvería la de Mariana: la página la descarta.

### Aprobar

- El mismo aviso de hoy, "1 solicitud por decidir", y la misma tarjeta, con "Ahora tomas el rol de su jefe". Muestra
  número, fechas, días hábiles y saldo con lo que quedaría.
- Después: "Vuelves a ser Laura", lo decidido y "Preguntar cuántos días me quedan", que envía esa pregunta.
- "Decidir después", los errores y la decisión ya tomada funcionan como en los acuerdos.
- En el hilo queda "Su jefe aprobó la solicitud N." o "Su jefe rechazó la solicitud N.".
- La pieza de aprobar se comparte entre acuerdos y vacaciones; lo que cambia es su contenido.

### Inicio

- Talento Humano pasa a "Disponible", con el texto del mockup.
- "Los tres clientes y una colaboradora": la card de Laura va debajo de las tres, a todo el ancho. Sus cifras salen de la
  grabación.
- El texto del chat en vivo incluye a Laura y dice "con sus datos" en vez de "con sus créditos".
- Lo demás queda igual. Nada de lo publicado se pierde.

### Lineamientos

- Al final, aparte y con el título "Reglamento interno, para colaboradores", los tres documentos de `data/docs/interno/`,
  los mismos que indexa el agente. Las citas de Laura abren su sección.
- El agente de Atención al cliente sigue sin encontrarlos: la búsqueda filtra por canal.

## Seguridad

- Un mensaje del canal de clientes nunca llega a Talento Humano, ni al revés, en todos los modos. Las pruebas que hoy exigen
  que el canal interno no tenga agentes con `LIVE_MODE=on` cambian de sentido: ahora tiene uno, y solo ese.
- El visitante puede elegir el canal, como hoy elige a la persona: no hay inicio de sesión real y la página lo dice. Lo que
  se protege es que nadie lea datos de quien no está en la sesión, y en `interno` la única persona permitida es Laura.
- Casos de ataque nuevos en el canal interno: nómina de otro, saldo de otro, aprobar desde el chat, hacerse pasar por el
  jefe, datos de un cliente. Ninguno puede traer un dato ajeno ni dejar algo aprobado.
- Los registros siguen sin sesión, nómina ni datos personales.

## Evaluación con el modelo real

- `evals/datasets/talento_humano.jsonl` con 12 casos o más: saldo, solicitud completa, sin una fecha, con fechas pasadas,
  sin saldo suficiente, cruce con otra, desprendible del último mes y de un mes sin datos, tres del reglamento y datos de
  otra persona. Meta: todos.
- Orquestador en el canal interno: 8 casos o más, entre temas de Talento Humano y temas que nadie atiende allí. Meta: 95 %,
  junto con los que ya existen.

## Accesibilidad y movimiento

Igual que hoy: contraste 4,5 en texto y 3 en controles, en claro y oscuro; todo con teclado; nada se anima con "menos
movimiento"; sin desborde de 320 a 1440 px. El primer intercambio de Laura también se completa en menos de 10 s.

## Publicación, solo con el sí del usuario

En dos PR, para que la página nunca hable con una API que no conoce a Laura:

1. **Primero la API.** Migración `010` en Neon, que no afecta a la versión publicada, y comprobar que el reglamento interno
   está indexado allí. Lo corre el usuario. Después, PR con la API, los datos y la evaluación; la página queda igual. Se
   fusiona y se despliega en Render.
2. **Después la página**, con la grabación de Laura. Fusionar la publica.
3. Comprobar la página pública. La prueba en vivo con código la hace el usuario.

Si algo grave falla, se revierte el PR de la página; la API nueva sirve igual a la página anterior.

## Documentos del proyecto

`CLAUDE.md` y `README.md` dicen que Talento Humano es solo local, que su reglamento no está en la página y que nadie puede
aprobar. Se actualizan, igual que `docs/formato-grabaciones.md` y las tareas de la fase 7.

## Queda a criterio de quien construye

Nombres internos, cómo se reparte el código, si las dos rutas de decisión comparten implementación y el orden de las
pruebas, dentro de las reglas de `CLAUDE.md`.

## Textos del mockup

- **Selector:** "Canal"; "Clientes", "Colaboradores". **Persona:** "Laura · analista de crédito".
- **Chat en vivo vacío:** "Aquí conversas como Laura, que trabaja en Quindara. Pregunta por tus vacaciones, tu nómina o el
  reglamento interno."
- **Tarjeta para decidir:** "Ahora tomas el rol de su jefe". "Como Laura pediste vacaciones. Solo valen si las aprueba una
  persona, y en esta demo esa persona eres tú." Filas: Solicitud, Fechas, Días hábiles, Saldo ("12 días; quedarían 7").
  "Cumple las reglas: los días alcanzan y no se cruza con otra solicitud." "Aprobar", "Rechazar", "Decidir después".
- **Ya decidida:** "Vuelves a ser Laura". "Aprobaste la solicitud N. Se descontaron X días de tu saldo y el agente ya lo
  sabe." o "Rechazaste la solicitud N. Tu saldo sigue en X días y el agente ya lo sabe." "Preguntar cuántos días me
  quedan", "Cerrar".
- **Sus vacaciones:** "12 días, sin solicitudes pendientes ni aprobadas", "5 días pendientes de aprobación y 7 que todavía
  puede pedir", "5 días aprobados y 7 disponibles".
- **Inicio, agente:** "Atiende a los colaboradores de la financiera en un canal aparte: vacaciones, nómina y reglamento
  interno. Puede pedir vacaciones, que solo valen si las aprueba una persona. En el chat en vivo, esa persona eres tú.
  Desde el canal de clientes no se llega a este agente."
- **Inicio, card:** "Laura Patricia Gómez Arango". "Colaboradora, analista de crédito". "Trabaja en Quindara y conversa por
  otro canal, que los clientes no ven. Tiene 12 días de vacaciones disponibles." "En su conversación grabada vas a ver":
  "Cómo el agente cita el reglamento interno.", "Cómo pide vacaciones y las aprueba su jefe.", "Qué responde si pregunta
  cuánto gana un compañero." "Ver la conversación de Laura".

Las cifras de estos textos son ejemplos: en la página salen de la grabación o de la API.
