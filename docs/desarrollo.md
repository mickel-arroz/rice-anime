# Desarrollar rice-anime

Cómo está organizado el código, cómo se arranca y qué comprobaciones hay que pasar.

## Estructura

- `apps/desktop`: app de escritorio (Electron, React y Vite).
- `apps/api`: API (Hono sobre Cloudflare Workers).
- `packages/shared`: lo que comparten las dos: el contrato de la API (`src/contract`) y las constantes, por temas (`src/constants`). Los tiempos, los límites y los órdenes de la API y del escritorio van ahí, aunque los use un solo módulo. Lo que solo cambia cómo se ve algo, como los fotogramas de una animación, se queda junto a su dibujo. Lo de `components/ui` también se queda ahí, como el tiempo para escribir varias letras en un desplegable: esa carpeta no conoce la app ni importa `@rice-anime/*`.

## Arrancar

Necesitas la versión de Node de `.node-version` y la de pnpm de `package.json`.

```bash
pnpm install
pnpm dev:api      # API local en http://localhost:8787
pnpm dev:desktop  # en otra terminal: la app, apuntando a la API local
```

`pnpm dev:desktop` baja antes ffmpeg y yt-dlp (`pnpm tools`, unos 200 MB en Windows, solo la primera vez) a `apps/desktop/tools/`, fuera de git. `pnpm check` no los baja: sin ellos omite los tests que los usan y lo dice; en CI, fallan. Las versiones y sus SHA-256 están en `apps/desktop/scripts/herramientas.json`, y si uno no coincide el script falla.

- ffmpeg no publica ejecutables. Se usan los que enlaza ffmpeg.org para Windows y Linux ([BtbN](https://github.com/BtbN/FFmpeg-Builds), LGPL); para macOS, donde no enlaza ninguno para Apple Silicon, los de [martin-riedl.de](https://ffmpeg.martin-riedl.de).
- BtbN borra sus versiones a los dos años: hay que fijar otra antes de finales de 2028. Que sea la última de un mes, porque las diarias duran dos semanas.

`PORT` cambia el puerto de la API local, y `RICE_ANIME_API_URL` la API a la que apunta la app sin instalar.

## Base de datos local

La API local guarda sus datos en `apps/api/local.db` (`LOCAL_DB_PATH` lo cambia) y aplica las migraciones pendientes al arrancar.

```bash
pnpm db:migrate   # crea la base local, o la pone al día, sin arrancar la API
pnpm db:generate  # crea una migración a partir de los cambios en apps/api/src/db/schema.ts
pnpm db:seed      # siembra un Usuario de prueba con una sesión nueva
```

`pnpm db:seed` imprime una línea `RICE_ANIME_SESSION_TOKEN=…`. Define esa variable y corre `pnpm dev:desktop` para entrar con esa sesión, sin Google. La app la guarda cifrada, así que después puedes abrirla sin la variable.

## Iconos

El icono de la app, los de la bandeja y el favicon salen de `packages/shared/src/constants/flor.ts`, como la marca de la ventana. Los archivos generados (`apps/desktop/build/` y `favicon.svg`) se versionan: si cambias la flor o la paleta, corre `pnpm --filter @rice-anime/desktop icons` y súbelos también.

## Comprobaciones

```bash
pnpm check   # lint, tipos y tests, a la vez
pnpm smoke   # compila la app y la abre con Playwright
pnpm build   # compila la app (necesita MAIN_VITE_API_URL) y empaqueta el Worker, sin desplegar
pnpm format  # aplica el formato y los arreglos de Biome
```

Los tests de Vitest van junto al código, en `src/**/*.test.ts`, y los de los scripts de la app, en `apps/desktop/scripts`. Los de la app compilada van en `apps/desktop/e2e`, y los de la empaquetada, en `apps/desktop/e2e-packaged`. Para apagar, reordenar o añadir un Sitio, sigue [`docs/guias/sitios.md`](guias/sitios.md).
