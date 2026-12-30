# Apagar, reordenar o añadir un Sitio

Para el dueño del repo. Los Sitios que usa la app son una lista, por prioridad, en `packages/shared/src/constants/sitios.ts`:

```ts
export const sitiosActivos: readonly Sitio[] = [
  animeav1,
  // animeflv,
  jkanime,
];
```

AnimeFLV está apagado desde el principio, por decisión del dueño. La app ya sabe leerlo: para usarlo basta con quitar `//` y desplegar la API.

La API se la dice a las apps, así que casi todo se cambia desplegándola:

| Qué                            | Qué se cambia                      | Qué se pone en producción      |
| ------------------------------ | ---------------------------------- | ------------------------------ |
| Apagar un Sitio, o reactivarlo | Comentar su línea, o quitarle `//` | La API                         |
| Cambiar el orden               | Mover las líneas                   | La API                         |
| Decir si pide la verificación  | Su `isLibre`                       | La API                         |
| Añadir uno nuevo               | Varios archivos                    | La API y una versión de la app |

La app instalada se entera al comprobar la sesión: al abrirla, al volver a su ventana o, como mucho, a los 15 minutos. La 1.2.0 y las anteriores no reciben la lista: siguen con AnimeAV1 y jkanime, en ese orden y sin AnimeFLV, hasta que se actualicen.

## Apagar un Sitio

1. Comenta su línea en `sitiosActivos`. Tiene que quedar alguno. No lo quites de `sitiosConocidos`: sin él no se entenderían los datos guardados.

   ```ts
   export const sitiosActivos: readonly Sitio[] = [
     animeav1,
     // animeflv,
     // jkanime,
   ];
   ```

2. Pasa `pnpm check`. Los tests tienen su propia lista, así que apagar uno no los hace fallar.
3. Si quieres verlo antes, arranca la API local con `pnpm dev:api` y la app con `pnpm dev:desktop`.
4. Fusiona el cambio en `main` y, desde ahí, despliega:

   ```bash
   pnpm deploy:api
   ```

No hay migraciones, ni hace falta un tag. No se borra nada: cada Anime sigue en el siguiente Sitio que lo tenga. Los Episodios que solo tenía el apagado se siguen viendo, y no se pueden pedir hasta que otro los tenga. Para reactivarlo, quita el comentario y despliega otra vez.

## Cambiar el orden

Mueve las líneas y sigue los mismos pasos desde el 2. Ten en cuenta dos cosas:

- **Al cambiar el primero**, cada app busca en él, uno a uno y con pausas, los Animes que se siguen desde otro. Si ese Sitio pide la verificación, no se le pide a nadie: las búsquedas paran y se intentan otra vez tras la siguiente Revisión.
- **En las Descargas** los Sitios libres van siempre antes que los que piden verificación, sea cual sea el orden. El orden decide entre los de la misma clase.

## Si un Sitio empieza a pedir la verificación, o deja de pedirla

Con `isLibre: true`, un Sitio que la pide cuenta como caído y nadie puede pasarla. Para que la app la ofrezca, cambia su `isLibre` a `false` y despliega la API. `packages/shared/src/constants/sitios.test.ts` comprueba ese dato de AnimeAV1 y de jkanime: cámbialo también ahí. Otras pruebas cuentan con él, así que pasa `pnpm check` y ajusta las que fallen.

## Añadir otro

Conviene hacerlo en dos veces: primero se publica apagado, y se activa cuando la versión que sabe leerlo ya está en la calle.

### 1. El código

1. **`packages/shared/src/constants/sitios.ts`**: su definición, junto a las otras. El `id` queda en los datos guardados y no se cambia nunca. Añádelo a `sitiosConocidos`, a `fichaPaths` y a `episodioPaths`, y a `sitiosActivos` con la línea comentada.
2. **`apps/desktop/src/main/sitios/<sitio>/`**: su adaptador, con la forma de `animeav1/`. En `adapter.ts`, qué páginas tiene; en `reader.ts`, cómo se lee cada una. Lo que tiene que dar lo explica `apps/desktop/src/main/sitios/adapter.ts`.
3. **`apps/desktop/src/main/sitios/adapters.ts`**: una línea con ese adaptador. Si falta, `pnpm check` lo dice.
4. **`packages/shared/src/constants/descargas.ts`**, solo si hace falta: en `pasosPropios`, en qué orden se prueban sus Servidores de video. Sin nada, MP4Upload, después Voe y después los demás.

No cambies `sitiosSinCabecera` (`packages/shared/src/contract/sitios-conocidos.ts`): son los que conocen las versiones antiguas.

### 2. Las pruebas

- **Del adaptador**: páginas reales guardadas en su carpeta `fixtures/`, con un `README.md` que diga de dónde salieron, y su `adapter.test.ts`. Ninguna prueba se conecta al Sitio.
- **De la app compilada**: un Sitio falso, como `apps/desktop/e2e/fake-animeav1.ts`, y su variable `RICE_ANIME_<ID>_URL` en `apps/desktop/e2e/fixtures.ts`, con `nowhere` por defecto, como las otras.
- **La lista**: las pruebas usan AnimeAV1 y jkanime aunque la de verdad cambie. La que necesite el nuevo da la suya:

  | Pruebas          | Dónde está la lista de siempre                  | Cómo se da otra                             |
  | ---------------- | ----------------------------------------------- | ------------------------------------------- |
  | Vitest           | `vitest.setup.ts`                               | La opción `activos` de las ayudas de prueba |
  | La app compilada | `activosEnv`, en `apps/desktop/e2e/fixtures.ts` | `activos`, en `startRealApi` y en `openApp` |

  Solo `packages/shared/src/constants/sitios.test.ts` mira la lista de verdad: que tenga alguno, sin repetir, y que todos sean conocidos.

Para probarlo a mano sin activarlo para nadie, dale otra lista a la API local. En PowerShell:

```powershell
$env:RICE_ANIME_SITIOS_ACTIVOS = "animeav1,<id>,jkanime"
pnpm dev:api
```

### 3. Publicarlo

1. Con su línea todavía comentada, publica una versión como siempre, con [`docs/publicar.md`](../publicar.md#cada-vez): primero la API y después la app.
2. Cuando esté publicada, quita el comentario, fusiónalo y despliega la API con `pnpm deploy:api`.
3. Pon al día los textos que nombran los Sitios: el [README](../../README.md), la descripción en `apps/desktop/electron-builder.ts` y [`docs/como-funciona.md`](../como-funciona.md).

Las versiones anteriores no ven el nuevo: la API no les manda nada de él, y siguen con los que conocen.
