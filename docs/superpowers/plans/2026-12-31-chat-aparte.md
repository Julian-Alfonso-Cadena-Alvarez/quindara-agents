# Chat aparte y transiciones suaves: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publicar la demo con el chat en su propia ventana, separado del diagrama, y con cambios de pantalla suaves.

**Architecture:** Dos componentes sin conocimiento del dominio hacen casi todo el movimiento: `Relevo` retiene lo anterior
mientras sale y `Fundido` funde un dibujo o un nombre con el siguiente. `Conversacion` pasa de una hoja compartida a dos
piezas con desplazamiento propio; en angosto, el detrás es un `<dialog>`. El reproductor y el chat en vivo no se rehacen.

**Tech Stack:** React 19, TypeScript, Vite, CSS Modules, vitest, Testing Library, oxlint, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-31-chat-aparte-design.md`. Sus tiempos y curvas son exactos. Quien coordina
entrega además la copia local del mockup aprobado; si se contradicen, manda el spec.

## Global Constraints

- Rama `018-chat-aparte`, desde `origin/main`. Un commit por tarea validada, con mensaje en español y
  `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- **Aprobar este plan es el sí para subir la rama, abrir el PR y fusionarlo, que publica la página.** Los subagentes no
  hacen ninguna de esas tres cosas: solo quien coordina, en la tarea 9.
- Solo cambia `web/` y la documentación. Sin dependencias nuevas. No se lee `.env`. No se modifican `.specify/`,
  `.claude/`, las grabaciones ni `src/`.
- Colores y medidas solo en `web/src/estilos/variables.css`. Cortes: 48rem y 60rem. Textos solo en `web/src/contenido/`.
- Toda animación o transición va dentro de `@media (prefers-reduced-motion: no-preference)`; con menos movimiento, las
  salidas tampoco esperan.
- Contraste: texto 4,5 a 1; líneas y controles 3 a 1. Área táctil mínima: `--alto-control`.
- Diseño atómico: un átomo no conoce el dominio y una página no trae estilos de un componente.
- Una prueba se cambia solo si el spec cambió ese comportamiento, y el commit dice cuál. Nunca se borra para que pase.
- El repositorio es público: ningún dato personal, enlace privado ni ruta del equipo en archivos o commits.

**Validación de cada tarea ("todo en verde"):**

```bash
pnpm --dir web run lint && pnpm --dir web run test && pnpm --dir web run build
```

## Review Focus

1. **Se cambia de página o de persona varias veces seguidas, o se vuelve atrás a mitad de la salida.** Queda la última
   elegida, una sola vez, y nunca una pantalla vacía. Tarea 1.
2. **La persona subió a leer mientras llega una respuesta.** El hilo no la arrastra; si envía un mensaje, vuelve al final.
   Tarea 3.
3. **Una respuesta más alta que la ventana del chat.** Se lee desde su comienzo, no desde el final. Tarea 3.
4. **Se gira la tableta con la hoja del detrás abierta.** La misma respuesta sigue a la vista en la columna y la página no
   queda bloqueada detrás de un velo. Tarea 4.
5. **Se detiene o falla una respuesta en vivo mientras los puntos esperan.** Los puntos se van y queda el aviso; el
   encabezado no se queda en "Preparando la respuesta…". Tarea 5.

## Mapa de archivos

| Archivo en `web/src/` | Responsabilidad |
|---|---|
| `api/useSalida.ts` | Mantener algo montado mientras termina de salir |
| `components/atoms/Relevo.tsx` | Lo anterior sale antes de que entre lo nuevo |
| `components/atoms/Fundido.tsx` | Funde un contenido con el siguiente en el mismo lugar |
| `components/atoms/Puntos.tsx` | Los tres puntos de espera |
| `components/molecules/Pliegue.tsx` | Abre y cierra con altura animada |
| `components/molecules/EncabezadoChat.tsx` | Quién atiende, título, etiqueta y acción |
| `components/molecules/EsperaRespuesta.tsx` | Avatar, nombre y puntos hasta que llega la respuesta |
| `components/organisms/RespuestaChat.tsx` | Una respuesta y cómo crece; sale de `TurnoConversacion` |
| `components/organisms/HojaDetras.tsx` | El detrás en pantallas angostas |
| `components/templates/MarcoPagina.tsx` | Ancho y alto de cada página; sale de `PlantillaSitio` |
| `api/useHilo.ts` | Desplazamiento del chat; reemplaza `useSeguirFinal.ts` |
| `api/atiende.ts` | Quién atiende y en qué estado está |

Decisiones que el spec deja abiertas y este plan fija:

- **La dirección cambia de inmediato; solo el contenido espera la salida.** El menú y los selectores responden al clic.
- **"Ir al final" baja el hilo.** Con menos movimiento, la conversación completa abre en la pregunta pedida o en la primera.
- **El aviso de aprobación no cambia su animación,** solo contra qué se ubica en pantallas anchas.
- **Las preguntas ya no se escriben letra por letra:** entran completas, como en el mockup. Se retiran esa escritura y el
  cursor.

---

### Task 1: Cambio de página

**Files:**
- Create: `api/useSalida.ts`, `components/atoms/Relevo.tsx`, `Relevo.module.css`, `components/templates/MarcoPagina.tsx`, `MarcoPagina.module.css`
- Modify: `estilos/variables.css`, `api/ritmo.ts`, `pages/App.tsx`, `pages/Demo.tsx`, `components/molecules/Menu.tsx`, `Menu.module.css`, `components/templates/PlantillaSitio.tsx`, `PlantillaSitio.module.css`
- Test: `components/atoms/Relevo.test.tsx`, `api/useSalida.test.tsx`, `estilos/movimiento.test.ts`, `pages/App.test.tsx`, `pages/Demo.test.tsx`

**Interfaces:**
- Produces: `useSalida(presente: boolean, ms: number): boolean`, verdadero mientras está o sale.
- Produces: `Relevo({ clave: string | number; className?: string; children: ReactNode })`.
- Produces: `SALIDA_MS = { pantalla: 130, pliegue: 300, hoja: 340 }` en `api/ritmo.ts`.
- Produces en `variables.css`: `--duracion-salida: 130ms`, `--duracion-llegada: 260ms`, `--duracion-raya: 280ms`,
  `--duracion-pliegue: 300ms`, `--duracion-hoja: 340ms`, `--curva-suave: cubic-bezier(0.2, 0.75, 0.3, 1)`,
  `--subida: 0.625rem`.
- Produces: `Demo({ parametros }: { parametros: URLSearchParams })`, sin leer la ruta por su cuenta.

- [x] **Step 1: Pruebas que fallan.** En `Relevo.test.tsx`, con reloj falso:

```tsx
it('lo anterior sale antes de que entre lo nuevo', () => {
  const { rerender } = render(<Relevo clave="a"><p>A</p></Relevo>)
  rerender(<Relevo clave="b"><p>B</p></Relevo>)
  expect(screen.getByText('A').parentElement).toHaveAttribute('inert')
  expect(screen.queryByText('B')).toBeNull()
  act(() => vi.advanceTimersByTime(130))
  expect(screen.queryByText('A')).toBeNull()
  expect(screen.getByText('B')).toBeInTheDocument()
})
```

  Además: `'varios cambios seguidos dejan solo el último'` (a, b, c en 100 ms: a los 130 ms del primero se ve C y nunca se vio
  B); `'volver al que salía lo deja donde estaba'` (a, b, a: se ve A sin `inert` y conserva su estado); `'con la misma clave
  pinta lo nuevo de inmediato'`; `'con menos movimiento cambia de una vez'`; `'al desmontar no deja temporizadores'`.
  En `useSalida.test.tsx`: sigue en `true` durante `ms`, y pasa a `false` de inmediato con menos movimiento.
  En `movimiento.test.ts`, leyendo `variables.css?raw`: cada `SALIDA_MS` es igual a su variable; y todo `animation` o
  `transition` de los `.css` del proyecto está dentro de un bloque `prefers-reduced-motion: no-preference`.
- [x] **Step 2:** `pnpm --dir web run test`. Esperado: fallan las nuevas por módulos que no existen.
- [x] **Step 3: `useSalida` y `Relevo`.** `Relevo` guarda el último elemento pintado y su clave; si la clave cambia, sigue
  pintando ese elemento, en la misma posición y con su misma `key`, hasta que venza el plazo. Así conserva estado y
  props: una página que sale no se entera de la dirección nueva. Un `div` con `key={clave}` lleva la clase de entrada o,
  al salir, la de salida e `inert`.
- [x] **Step 4: Páginas.** En `App`: `Suspense` > `Relevo clave={ruta.pagina ?? 'no-existe'}` > `MarcoPagina` > página. `Suspense`
  va por fuera para que la entrada empiece cuando la página ya se descargó. `App` pasa `ruta.parametros` a `Demo`; las
  pruebas de `Demo` la montan con un envoltorio que llama a `useRuta`.
- [x] **Step 5: Menú.** Tres columnas iguales y una sola raya que se mueve con `transform` según la página activa. Sin
  página activa no hay raya. `aria-current` y el peso del texto no cambian.
- [x] **Step 6:** En `App.test.tsx`, `'al cambiar de página, la que sale no cambia de contenido'`: en `/demo?persona=2`, clic en
  Inicio; antes de 130 ms sigue marcada Andrés Felipe y la dirección ya es `/`.
- [x] **Step 7:** Todo en verde y commit: `feat(web): cambio de página suave`.

### Task 2: Selectores y cambio de conversación

**Files:**
- Modify: `components/organisms/GrupoOpciones.tsx`, `.module.css`, `components/molecules/OpcionRadio.tsx`, `.module.css`, `pages/Demo.tsx`, `estilos/variables.css`, `estilos/contraste.test.ts`
- Test: `pages/Demo.test.tsx`

**Interfaces:**
- Consumes: `Relevo`.
- Produces: `GrupoOpciones` acepta `variante?: 'fichas' | 'segmentos'`, por defecto `'fichas'`; `--duracion-segmento: 240ms`.

- [x] **Step 1: Prueba que falla.** En `Demo.test.tsx`: `'al cambiar de persona, el selector responde ya y la conversación anterior
  sale primero'`: tras el clic en Andrés Felipe su radio está marcado de inmediato, la conversación de Mariana sigue con
  `inert`, y a los 130 ms solo está la nueva.
- [x] **Step 2:** Correrla. Esperado: falla, porque la conversación cambia de golpe.
- [x] **Step 3: Contenido.** `Relevo` alrededor de lo que hoy es `children` de `PlantillaDemo`, con clave `modo persona pregunta`. El
  aviso sin cupo queda por fuera.
- [x] **Step 4: Estilos.** Siguen siendo radios nativos dentro de `fieldset`; el círculo se oculta a la vista, no al teclado ni al
  lector. Ficha elegida: fondo `--color-acento`, texto `--color-sobre-acento` y peso medio. Segmentos: dos columnas iguales
  sobre `--color-linea` y un fondo `--color-hoja` que se desliza con `transform`. En angosto las fichas van en una fila
  con desplazamiento lateral, y la elegida queda a la vista. El foco se ve en las dos. Agregar a `contraste.test.ts` los
  pares nuevos.
- [x] **Step 5:** Todo en verde y commit: `feat(web): selectores de la demo`.

### Task 3: El chat en su propia ventana

**Files:**
- Create: `api/useHilo.ts`, `api/atiende.ts`, `components/molecules/EncabezadoChat.tsx`, `EncabezadoChat.module.css`
- Modify: `components/organisms/Conversacion.tsx`, `.module.css`, `components/organisms/ColumnaDetras.module.css`, `components/molecules/AvisoSolicitud.module.css`, `components/templates/PlantillaDemo.module.css`, `PlantillaSitio.module.css`, `MarcoPagina.module.css`, `HojaMensaje.module.css`, `pages/DemoGrabada.tsx`, `pages/DemoEnVivo.tsx`, `contenido/textos.ts`, `estilos/variables.css`
- Delete: `api/useSeguirFinal.ts` y su prueba
- Test: `api/useHilo.test.tsx`, `api/atiende.test.ts`, `pages/Demo.test.tsx`, `pages/DemoEnVivo.test.tsx`

**Interfaces:**
- Produces: `useHilo({ cambio, activo, retomar, suave, saltada, abrirEn }: { cambio: unknown; activo: boolean; retomar: string | number; suave: boolean; saltada: boolean; abrirEn?: number }): RefObject<HTMLDivElement | null>`.
- Produces: `atiendeEn(turnos: readonly Turno[], enCurso: boolean, preguntando: boolean): { quien: string; estado: 'espera' | 'elige' | 'filtro' | 'atiende' }`.
  `quien` es `orquestador` hasta que haya un agente; mientras se elige el siguiente, sigue el anterior. `espera` si el turno
  en curso no tiene respuesta; `filtro` si `quienResponde` da `aviso`; `elige` si nadie ha atendido.
- Produces: `EncabezadoChat({ id, titulo, quien, estado, etiqueta, accion })`; `etiqueta` y `accion` son `ReactNode`.
- `Conversacion` recibe `etiqueta: string`, `accion?: ReactNode` y `abrirEn?: number`. `datos` pasa a ser lo primero del hilo.
- Textos nuevos en `TEXTOS.conversacion`: `estado.espera` "Preparando la respuesta…", `estado.elige` "El orquestador elige quién
  atiende", `estado.filtro` "Un filtro detuvo la pregunta", `estado.atiende(agente)` "Atiende {agente}"; `TEXTOS.enVivo.etiquetaChat`
  "En vivo, es una demo"; `TEXTOS.grabacion.etiqueta(fecha)` "Grabada el {fecha}".

- [x] **Step 1: Pruebas que fallan.** En `useHilo.test.tsx`, con `scrollHeight` 1000 y `clientHeight` 400 simulados:
  `'baja el hilo y nunca la página'` (con `suave: false`, `scrollTop` queda en 600; `window.scrollTo`, `scrollBy` y
  `scrollIntoView` no se llaman); `'no arrastra a quien subió a leer, y al enviar vuelve al final'`; `'una respuesta más alta que la
  ventana se ve desde su comienzo'` (con `[data-escribiendo]` de 700 px, su borde de arriba queda a la vista);
  `'saltar al final baja aunque ya terminó'`; `'abrirEn deja esa pregunta arriba'`; `'suave: se acerca por cuadros y al desmontar no
  queda ninguno pendiente'`. En `atiende.test.ts`, un caso por estado, más el turno detenido en vivo: vuelve al anterior.
- [x] **Step 2:** Correrlas. Esperado: fallan por módulos que no existen.
- [x] **Step 3: `useHilo`.** Conserva las reglas de `useSeguirFinal` (tolerancia de 48 px; deja de seguir si la persona sube), ahora
  sobre el elemento. Con `suave`, durante 900 ms desde cada cambio recorre en cada cuadro el 30 % de lo que falta,
  mínimo 1 px, y recalcula el destino: así acompaña lo que todavía crece. Se cancela si la persona sube.
- [x] **Step 4: Alto.** En `PlantillaSitio`, la barra y la página van en un contenedor de `min-height: 100dvh`; si contiene la demo,
  `height: max(38rem, 100dvh)`. El pie queda después. La cadena hasta el chat es flexible, con `min-height: 0`: ninguna
  medida de la barra escrita a mano. En angosto el `h1` se oculta a la vista, no al lector.
- [x] **Step 5: Dos piezas.** Rejilla `minmax(0, 1fr) var(--ancho-recorrido)`, separación `--entre-piezas: 1.75rem`. Chat: fondo
  `--color-hoja`, `--radio-ventana: 1.125rem`, sombra nueva `--sombra-ventana` con los valores claro y oscuro del mockup; columna
  flexible con encabezado, hilo (`overflow-y: auto`) y pie. Con pocos mensajes, quedan abajo. Detrás: solo borde
  `--color-linea`, sin fondo. Desaparecen el pie fijo, `--alto-pie`, `--alto-chat` y `--alto-panel`. `HojaMensaje` y el
  estado vacío pasan a tener su propia hoja.
- [x] **Step 6: Nada se pierde.** Grabada: fecha, modelo, archivo y selector de grabación al comienzo del hilo; la fecha también en
  el encabezado. En vivo: el aviso de la demo al comienzo del hilo, "Empezar otra conversación" en el encabezado y los
  mensajes que quedan encima del campo.
- [x] **Step 7: Aviso de aprobación.** Desde 60rem se ubica contra la zona de las dos piezas, arriba a la derecha, y la columna le deja
  `--alto-aviso`. Entre 48 y 60rem, como en teléfono. Prueba en `DemoEnVivo.test.tsx`: las que hay siguen pasando sin
  cambios.
- [x] **Step 8:** `DemoGrabada` pasa `abrirEn={completa ? (pregunta ?? 1) : undefined}` y deja de llamar a `scrollIntoView`.
- [x] **Step 9:** En angosto, el detrás sigue por ahora debajo del mensaje; lo cambia la tarea 4. Todo en verde y commit:
  `feat(web): el chat en su propia ventana`.

### Task 4: El detrás como hoja en pantallas angostas

**Files:**
- Create: `components/organisms/HojaDetras.tsx`, `HojaDetras.module.css`
- Modify: `components/organisms/Conversacion.tsx`, `TurnoConversacion.tsx`, `.module.css`, `DetrasRespuesta.tsx`, `.module.css`, `components/molecules/VerDetras.tsx`, `.module.css`, `api/turnos.ts`, `contenido/textos.ts`, `pruebas/preparar.ts`
- Delete: `api/useSinSalto.ts` y su prueba; `idDetras`; `AccesoDetras.panel` y `onCerrar`
- Test: `components/organisms/HojaDetras.test.tsx`, `pages/Demo.test.tsx`, `pages/DemoEnVivo.test.tsx`

**Interfaces:**
- Consumes: `useSalida`, `SALIDA_MS.hoja`.
- Produces: `HojaDetras({ abierta: boolean; onCerrar: () => void; children: ReactNode })`; `TEXTOS.detras.cerrar` "Cerrar".

- [x] **Step 1: Pruebas que fallan.** `pruebas/preparar.ts` agrega `showModal` y `close` a `HTMLDialogElement`, que jsdom no trae:
  cambian `open`, y `close` emite `close`. En `HojaDetras.test.tsx`: `'abre como diálogo modal con nombre'`; `'cierra con el botón, con
  Escape y tocando el velo, pero no al tocar su contenido'`; `'al cerrar conserva lo que mostraba hasta que termina de bajar'`
  (340 ms). En `Demo.test.tsx`, donde hoy se busca debajo del mensaje: el botón abre la hoja y pausa; al cerrar, el foco
  vuelve al botón; `'al girar a ancha con la hoja abierta, la respuesta sigue en la columna y no queda ningún diálogo'`.
- [x] **Step 2:** Correrlas. Esperado: fallan.
- [x] **Step 3: Construir.** `<dialog>` nativo con `showModal()`: el navegador retiene el foco y bloquea lo de atrás. Escape pasa por el
  evento `cancel`, que se previene para cerrar con la salida. Alto máximo 82dvh, `--radio-l` arriba, velo con
  `--color-velo`, contenido con desplazamiento propio y sin arrastrar la página. En angosto el diagrama abre desplegado,
  como en el mockup.
- [x] **Step 4:** Quitar lo que queda sin uso. `grep -rn "useSinSalto\|idDetras" web/src` no encuentra nada.
- [x] **Step 5:** Todo en verde y commit: `feat(web): el detrás como hoja en el teléfono`.

### Task 5: Mensajes y agentes

**Files:**
- Create: `components/atoms/Fundido.tsx`, `.module.css`, `components/atoms/Puntos.tsx`, `.module.css`, `components/molecules/EsperaRespuesta.tsx`, `.module.css`, `components/organisms/RespuestaChat.tsx`, `.module.css`
- Modify: `api/ritmo.ts`, `api/escritura.ts`, `components/molecules/EncabezadoChat.tsx`, `MensajeChat.tsx`, `.module.css`, `TextoEscribiendose.tsx`, `.module.css`, `components/organisms/TurnoConversacion.tsx`, `.module.css`, `estilos/variables.css`
- Delete: `components/atoms/Cursor.tsx`, `.module.css`
- Test: `components/atoms/Fundido.test.tsx`, `components/molecules/MensajeChat.test.tsx`, `api/escritura.test.ts`, `api/reproductor.test.ts`, `pages/Demo.test.tsx`, `pages/DemoEnVivo.test.tsx`

**Interfaces:**
- Produces: `Fundido({ clave: string; children: ReactNode })`; `EsperaRespuesta({ quien: string })`.
- Produces en `variables.css`: `--duracion-agente: 420ms`, `--curva-agente: cubic-bezier(0.4, 0, 0.2, 1)`,
  `--duracion-pregunta: 150ms`, `--duracion-palabra: 280ms`, `--alto-espera`.
- `RITMO` pierde `letraMs` y `preguntaMaximaMs`; `antesDeEnviarMs: 260`, `grupoMs: 53`, `respuestaMaximaMs: 2600`. Los demás
  no cambian. `INTERCAMBIO_MAXIMO_MS` queda en 5560.

- [x] **Step 1: Pruebas que fallan.**

```ts
it('una pregunta aparece completa y espera antes de enviarse', () => {
  const guion = guionPregunta('¿Cuánto debo?')
  expect(visiblesEn(guion, 0)).toBe('¿Cuánto debo?'.length)
  expect(guion.duracionMs).toBe(260)
})
```

  `Fundido.test.tsx`: `'el anterior queda debajo, oculto para lectores'` y `'con menos movimiento solo queda el nuevo'`.
  `MensajeChat.test.tsx`: `'las palabras que faltan ocupan su lugar y un monto nunca se parte'`. `Demo.test.tsx`: `'mientras espera
  firma el orquestador, y el agente cuando lo elige'`; `'al llegar la respuesta los puntos se van'`; `'una respuesta que ya
  estaba no vuelve a crecer'` (otra persona, y volver a pausar y seguir). `DemoEnVivo.test.tsx`: `'al detener, los puntos se
  van y el encabezado deja de esperar'`, y lo mismo si falla la red.
- [x] **Step 2:** Correrlas. Esperado: fallan.
- [x] **Step 3: Ritmo y texto.** `guionPregunta` da un solo corte en 0. En la respuesta, cada palabra es un `span` que pasa de
  transparente a visible; una cifra entera es un solo `span`. El texto completo sigue disponible una sola vez para
  lectores de pantalla. Se quitan el estilo `borrador` y el cursor.
- [x] **Step 4: Agentes.** `Fundido` apila en la misma celda el anterior (`aria-hidden`) y el nuevo, y cruza opacidad y escala
  0,88. Lo usan el avatar y el estado del encabezado, y el avatar y el nombre de `EsperaRespuesta`, que muestra los
  puntos en un globo y lleva "Preparando la respuesta…" solo para lectores.
- [x] **Step 5: Llegada.** La pregunta entra desde abajo a la derecha. El aviso de cambio se abre en altura. `RespuestaChat` recuerda
  al montarse si se estaba escribiendo: solo entonces crece, con altura mínima `--alto-espera` (lo que mide la espera) y
  un recorte que parte del tamaño del globo de puntos.
- [x] **Step 6: Medir en el navegador** el primer intercambio de cada persona, a 1280 y 390 px: menos de 10 s, y ningún cambio de
  altura mayor de 24 px entre dos cuadros mientras la respuesta crece.
- [x] **Step 7:** Todo en verde y commit: `feat(web): mensajes y cambio de agente suaves`.

### Task 6: El detrás de la respuesta

**Files:**
- Create: `components/molecules/Pliegue.tsx`, `.module.css`
- Modify: `components/organisms/DetrasRespuesta.tsx`, `.module.css`, `components/organisms/Conversacion.tsx`, `ColumnaDetras.module.css`, `estilos/variables.css`
- Test: `components/molecules/Pliegue.test.tsx`, `components/organisms/DetrasRespuesta.test.tsx`

**Interfaces:**
- Consumes: `useSalida`, `SALIDA_MS.pliegue`, `Relevo`.
- Produces: `Pliegue({ id: string; abierto: boolean; children: ReactNode })`; `--duracion-bloque: 280ms`, `--demora-bloque: 55ms`.

- [x] **Step 1: Pruebas que fallan.** `Pliegue`: `'al cerrar conserva el contenido, inerte, hasta que se pliega'` (300 ms) y `'lo que está abierto al
  montar no se anima'`. En `DetrasRespuesta.test.tsx`, `'cerrarlo y abrirlo no repite la animación'` sigue igual.
- [x] **Step 2:** Correrlas. Esperado: fallan.
- [x] **Step 3: Construir.** `Pliegue` anima `grid-template-rows`. Al elegir otra respuesta, el detrás cambia con `Relevo` (clave: el
  número de la pregunta) y sus bloques entran uno tras otro. Un paso nuevo de la misma pregunta no repite esa entrada. La
  columna se desplaza con `scroll-behavior: smooth`; `useAcompanar` no cambia.
- [x] **Step 4:** Todo en verde y commit: `feat(web): el detrás entra por partes`.

### Task 7: Inicio y lineamientos

**Files:**
- Modify: `pages/Inicio.module.css`, `components/organisms/TarjetaCliente.module.css`, `components/molecules/Seccion.module.css`, `components/organisms/Portada.module.css`, `components/organisms/DocumentoLineamientos.module.css`, `estilos/variables.css`
- Test: `pages/App.test.tsx`

- [x] **Step 1: Cards.** Fondo `--color-hoja`, borde `--color-linea`, `--radio-tarjeta: 0.875rem`, relleno `--espacio-5`, sombra
  `--sombra-ventana`, separación `--entre-tarjetas: 1.25rem`. Desaparecen las líneas entre clientes. Desde 60rem siguen
  compartiendo filas: mismo alto y datos alineados.
- [x] **Step 2: Secciones.** `animation-timeline: view()`, `animation-range: entry 0px entry 110px`, de opacidad 0,15 a 1, dentro de
  `@supports (animation-timeline: view())` y de `@media screen and (prefers-reduced-motion: no-preference)`: sin soporte, y al
  imprimir, se ven completas. La portada entra en 300 ms: primero `.quien`, y `.porque`
  70 ms después.
- [x] **Step 3: Sección citada.** 2.600 ms, tras 250 ms: de transparente a `--color-cifra` y de ahí a su resaltado de hoy.
- [x] **Step 4:** Las pruebas del inicio pasan sin cambios: las secciones en su orden, las cifras y los enlaces. Ninguna información se
  va.
- [x] **Step 5:** Todo en verde y commit: `feat(web): clientes en cards y secciones que se aclaran`.

### Task 8: Revisión final

**Files:**
- Modify: `CLAUDE.md` y `README.md` donde describan el chat anterior, y lo que encuentre la revisión

- [x] **Step 1: Navegador**, sobre la compilación, a 1280×860, 1024, 768 y 390 px, en claro y oscuro: `/`, `/demo` con las tres
  personas y `/lineamientos`. Sin errores de consola, sin desborde horizontal y con `window.scrollY` en 0 durante toda una
  conversación. Comparar con el mockup.
- [x] **Step 2: En vivo en local**, con la API de desarrollo: una conversación con un acuerdo hasta decidirlo, detener una respuesta y
  empezar otra. Pocas preguntas: el modelo es gratuito. Si la API no arranca en local, se dice y quedan las pruebas
  automáticas. Hecho con el modelo real: el acuerdo, su aprobación y la pregunta siguiente. Detener y empezar otra se
  probaron contra una API simulada.
- [x] **Step 3: Teclado, menos movimiento y ventana baja** (1280×500 y 390×500): foco siempre visible, orden lógico, Escape cierra la
  hoja, nada se anima y el campo se alcanza.
- [x] **Step 4: SC-001** con la compilación final: menos de 10 s.
- [x] **Step 5: Sin uso.** Ningún componente, texto ni variable CSS que ya nadie use.
- [x] **Step 6: Revisión de toda la rama** con un subagente nuevo, contra el spec y el Review Focus. Corregir y volver a revisar hasta
  que no quede nada importante.
- [x] **Step 7:** Además de "todo en verde", el backend: `uv run ruff check . && uv run mypy && uv run pytest -q tests/unit`. Commit:
  `docs: chat aparte`.

### Task 9: Publicar

Solo quien coordina.

- [x] **Step 1:** `git diff --stat origin/main` toca únicamente `web/`, `docs/`, `CLAUDE.md` y `README.md`, sin datos personales.
- [ ] **Step 2:** Subir `018-chat-aparte` y abrir el PR hacia `main`, con capturas del antes y el después descritas en palabras.
- [ ] **Step 3:** Con "backend (uv)" y "frontend (pnpm)" en verde, fusionar. Si alguno falla, corregir en la rama; nunca saltárselo.
- [ ] **Step 4:** Esperar el trabajo "deploy (Cloudflare Pages)" de `main` en verde.
- [ ] **Step 5: Comprobar en https://quindara-agents.pages.dev**, a 1280 y 390 px: las tres páginas, una conversación grabada por persona,
  la hoja del teléfono, una cita a lineamientos y "En vivo" hasta que pide el código. Que lo publicado es esta versión: el
  archivo principal es el de la compilación de `main`. El código de acceso lo escribe el usuario.
- [ ] **Step 6:** Si algo grave falla en producción, revertir el PR con otro PR, que vuelve a publicar la versión anterior, y avisar.

La API de Render no cambia: no hay nada que desplegar allá.
