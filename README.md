# rice-anime

App de escritorio que sigue los Animes que estás viendo en jkanime y descarga sus Episodios nuevos. El vocabulario está en [`GLOSSARY.md`](GLOSSARY.md) y las decisiones en [`docs/adr/`](docs/adr/).

## Estructura

- `apps/desktop`: app de escritorio (Electron, React y Vite).
- `apps/api`: API (Hono sobre Cloudflare Workers).
- `packages/shared`: contrato de la API, compartido por las dos.

## Desarrollo

Necesitas la versión de Node de `.node-version` y la de pnpm de `package.json`.

```bash
pnpm install
pnpm dev:api      # API local en http://localhost:8787
pnpm dev:desktop  # en otra terminal: la app, apuntando a la API local
```

`PORT` cambia el puerto de la API local, y `RICE_ANIME_API_URL` la API a la que apunta la app sin instalar. La URL que queda fija en una compilación es `MAIN_VITE_API_URL`.

## Comprobaciones

```bash
pnpm check   # lint, tipos y tests, a la vez
pnpm smoke   # compila la app y la abre con Playwright
pnpm build   # compila la app y empaqueta el Worker, sin desplegar
pnpm format  # aplica el formato y los arreglos de Biome
```

Los tests de Vitest van junto al código, en `src/**/*.test.ts`. Los de la app compilada van en `apps/desktop/e2e`.
