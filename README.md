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

### Base de datos local

La API local guarda sus datos en `apps/api/local.db` (`LOCAL_DB_PATH` lo cambia) y aplica las migraciones pendientes al arrancar.

```bash
pnpm db:migrate   # crea la base local, o la pone al día, sin arrancar la API
pnpm db:generate  # crea una migración a partir de los cambios en apps/api/src/db/schema.ts
pnpm db:seed      # siembra un Usuario de prueba con una sesión nueva
```

`pnpm db:seed` imprime una línea `RICE_ANIME_SESSION_TOKEN=…`. Define esa variable y corre `pnpm dev:desktop` para entrar con esa sesión, sin Google. La app la guarda cifrada, así que después puedes abrirla sin la variable.

### Iconos

El icono de la app y el favicon salen de `apps/desktop/brand/logo.svg`. Los archivos generados (`apps/desktop/build/` y `favicon.svg`) se versionan: si cambias el logo o la paleta, corre `pnpm --filter @rice-anime/desktop icons` y súbelos también.

## Comprobaciones

```bash
pnpm check   # lint, tipos y tests, a la vez
pnpm smoke   # compila la app y la abre con Playwright
pnpm build   # compila la app y empaqueta el Worker, sin desplegar
pnpm format  # aplica el formato y los arreglos de Biome
```

Los tests de Vitest van junto al código, en `src/**/*.test.ts`. Los de la app compilada van en `apps/desktop/e2e`.
