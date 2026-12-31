# Web de Quindara Agents

Tres páginas: el inicio (`/`), que explica el proyecto; la demo (`/demo`), que reproduce conversaciones
grabadas y, con un código de acceso, permite chatear en vivo; y los lineamientos (`/lineamientos`), las reglas que lee el
agente de Atención al cliente.

```
pnpm install
pnpm run dev
pnpm run test
pnpm run build
pnpm run lint
```

- Colores, tipografía, espacios y radios: `src/estilos/variables.css` (claro y oscuro).
- Textos de la página: `src/contenido/textos.ts`. Personajes: `src/contenido/personajes.ts`.
- Inicio: textos en `src/contenido/inicio.ts`; lo que se ve en cada conversación, en `src/contenido/clientes.ts`, con una
  prueba contra las grabaciones. Las cifras de los clientes salen de `contexto` en cada archivo.
- Autor: `src/contenido/autor.ts` y `public/autor.jpg`, cuadrada, de menos de 40 KB y sin metadatos.
- Al repetir `make eval`, actualiza `src/contenido/resultados.ts`: un elemento por conjunto de preguntas.
- Lineamientos: se generan al compilar de `../data/docs/clientes/*.md`, los mismos archivos que indexa `make index`.
  `src/contenido/lineamientos.ts` arma las anclas con la regla de `src/quindara/rag/documentos.py`; una prueba las
  compara con `src/contenido/__fixtures__/anclas-backend.json`, que se actualiza si cambia un título. El enlace a una
  sección es `/lineamientos#documento/ancla`.
- "Ver el código" aparece al poner la dirección en `src/contenido/repositorio.ts`; con `null` no se muestra.
- Rutas: `src/api/rutas.ts`, sobre la History API. Los enlaces son `<a>` normales. `/demo?persona=2&pregunta=4`
  abre a esa persona en esa pregunta y `/demo?modo=en-vivo` abre el chat en vivo. No crees un `404.html`: sin él, Cloudflare Pages responde `index.html` en
  cualquier ruta y recargar `/demo` o `/lineamientos` funciona.
- Créditos de la persona: en una grabación salen de `contexto`; en vivo, de `POST /ficha`. Si faltan, el detrás muestra
  los resúmenes de las herramientas.
- Nombres legibles de las herramientas: `src/contenido/herramientas.ts`, por agente. Los temas de cada agente: `src/contenido/textos.ts`.
- Escritura de los mensajes: `src/api/escritura.ts` decide cuánto se ve y `src/api/ritmo.ts` tiene todos los tiempos. Es solo presentación: la API entrega cada respuesta completa.
- Recorrido: `src/api/recorrido.ts` decide qué se muestra y `src/api/animacion.ts`, qué se mueve; las duraciones están en `variables.css`. `src/api/historial.ts` cuenta el contexto y `src/api/hallazgos.ts` dice qué se consultó.
- Componentes: `src/components/{atoms,molecules,organisms,templates}`; los datos bajan desde `src/pages`.
- Grabaciones: [`docs/formato-grabaciones.md`](../docs/formato-grabaciones.md).
- Chat en vivo: `.env.example`. `make dev` y `make web`, desde la raíz, ya lo activan.
