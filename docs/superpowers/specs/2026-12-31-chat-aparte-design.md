# Chat aparte y transiciones suaves

Estado: **aprobado** el 2026-12-31 sobre el mockup "Chat aparte y transiciones suaves" (computador y teléfono).

## Para qué

Que la información no cambie de golpe y que la conversación se lea como un chat de verdad, separado del diagrama que
explica lo que pasó por dentro. Cada animación dice algo: qué entró, qué salió, quién atiende o qué se abrió.

## Lo que pidió el usuario

- Animaciones útiles en los cambios de pantalla.
- El chat, grabado y en vivo, en su propia pieza, a la vista junto al diagrama y con la misma identidad visual.
- El inicio conserva toda su información.
- Mensajes y secciones del inicio más rápidos que en la primera versión.
- Cambio de agente más suave.
- Los tres clientes del inicio, en cards.

## Límites

- Con "menos movimiento" en el sistema, nada se anima y nada espera.
- El primer intercambio se ve completo en menos de 10 s (SC-001).
- La página nunca se mueve sola mientras se conversa.
- La aprobación de acuerdos se conserva: el aviso entra desde la derecha o desde abajo y llama la atención cada cierto
  tiempo, sigue el cambio a asesor y la decisión queda en el chat.
- La API, los agentes, los prompts y las grabaciones no cambian. No hay dependencias nuevas.
- El ritmo del diagrama tampoco cambia.

## Enfoques

1. **Animaciones propias en CSS y un componente que retiene lo anterior mientras sale (elegido).** Funciona igual en
   todos los navegadores, se prueba sin navegador y no pesa. A cambio, la salida se programa a mano.
2. **View Transitions del navegador.** Menos código para fundir páginas, pero congela la pantalla mientras corre: el chat
   dejaría de escribir, y con páginas que se descargan al abrirlas la foto sale vacía.
3. **Una librería de animación.** Resuelve entradas y salidas, pero agrega peso y una dependencia para seis movimientos.

## Demo

**Computador (desde 60rem).** La demo ocupa el alto de la ventana y el pie del sitio queda debajo. Dos piezas separadas por
28 px: el chat, una ventana con fondo de hoja y sombra, y el detrás, una tarjeta más discreta, solo con borde. Cada una se
desplaza por dentro.

**El chat** tiene tres partes:

- **Encabezado:** avatar de quien atiende, título y estado ("Atiende Cobranza", "Preparando la respuesta…"). A la derecha,
  la fecha de la grabación o "En vivo, es una demo". En pantallas de menos de 48rem no se muestra: no cabe, y la fecha y
  el aviso de la demo ya abren el hilo. En vivo, también "Empezar otra conversación".
  Si la respuesta es un texto fijo, el estado dice la causa: "Un filtro detuvo la pregunta" (el de entrada), "Un filtro
  detuvo la respuesta" (el de salida) o "El agente no respondió" (un fallo o la falta de cupo).
- **Hilo:** empieza con los datos que hoy van arriba (fecha, modelo y archivo, o el aviso de la demo) y sigue con los
  mensajes. Acompaña lo último que llega. Si la persona sube a leer, no la mueve.
- **Pie:** los controles de la grabación, o los mensajes que quedan y el campo.

**Teléfono y tableta (hasta 60rem).** El chat ocupa todo el ancho. El detrás es una hoja que sube desde abajo, con velo y
"Cerrar"; también se cierra con Escape o tocando el velo. Hoy se abre dentro del chat, debajo del mensaje.

**Aviso de aprobación.** En computador ocupa la parte de arriba de la columna del detrás, que le deja su lugar; hoy tapa el
menú. En teléfono sigue encima del campo.

**Selectores.** Las personas son fichas. "Grabada / En vivo" es un control con un fondo que se desliza.

## Inicio y lineamientos

- Cada cliente en su card, a 20 px de las otras.
- La portada entra al abrir. Las demás secciones se aclaran al bajar.
- La sección citada se enciende y después queda con su resaltado de hoy. Sigue abriéndose en otra pestaña, para no perder
  la conversación.

## Movimiento

| Qué | Cuánto |
|---|---|
| Sale lo anterior, al cambiar de página, persona o modo | 130 ms |
| Entra lo nuevo: aparece y sube 10 px | 260 ms |
| Raya del menú | 280 ms |
| Fondo de "Grabada / En vivo" | 240 ms |
| Bloques del detrás, uno tras otro | 280 ms, cada 55 ms |
| El diagrama se despliega y se pliega | 300 ms |
| Sube y baja la hoja del teléfono | 340 ms |
| Entra una pregunta, completa | 150 ms, y 260 ms hasta que se envía |
| Cambio de agente: avatar, nombre y estado se funden; el aviso se abre | 420 ms |
| El globo de los puntos crece hasta ser la respuesta | 420 ms |
| Respuesta | 19 ms por palabra, cada grupo con un fundido de 280 ms |
| Secciones del inicio | se aclaran de 15 % a 100 % en 110 px de desplazamiento |
| Portada del inicio | 300 ms |
| Sección citada | 2.600 ms |

Curvas: `cubic-bezier(.4, 0, .2, 1)` para lo de los agentes y `cubic-bezier(.2, .75, .3, 1)` para lo demás.

El globo que crece, y los avisos que se abren al final del hilo, usan `cubic-bezier(.3, .1, .7, .9)`, en los mismos 420 ms.
Con la curva de los agentes, una respuesta larga saltaba de 33 a 43 px en un solo cuadro; con esta, hasta 22 px.

## Lo que decide quien construye

Nombres, reparto en componentes atómicos y cómo se prueba cada movimiento.
