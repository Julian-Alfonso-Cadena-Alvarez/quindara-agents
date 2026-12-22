# Web de Quindara Agents

Página de la demo: reproduce conversaciones grabadas y, solo en local, permite chatear en vivo.

```
pnpm install
pnpm run dev
pnpm run test
pnpm run build
pnpm run lint
```

- Colores, tipografía, espacios y radios: `src/estilos/variables.css` (claro y oscuro).
- Textos de la página: `src/contenido/textos.ts`. Personajes: `src/contenido/personajes.ts`.
- Componentes: `src/components/{atoms,molecules,organisms,templates}`; los datos bajan desde `src/pages`.
- Grabaciones: [`docs/formato-grabaciones.md`](../docs/formato-grabaciones.md).
- Chat en vivo: `.env.example`. `make dev` y `make web`, desde la raíz, ya lo activan.
