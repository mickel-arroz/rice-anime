# La Revisión corre en la app de escritorio, no en la nube

jkanime está detrás de una Verificación anti-bots de Cloudflare: una prueba del 2026-12-19 devolvió 403 con el reto de Turnstile. Un cron en la nube sale desde IPs de datacenter, que Cloudflare bloquea, y nadie podría resolver el reto. Por eso la Revisión la hace cualquier Dispositivo que tenga la app abierta, cada 4 horas. El Usuario resuelve la Verificación anti-bots a mano cuando la app se lo pide, y el resultado se comparte por la API.

## Consequences

Si ningún Dispositivo está encendido, nadie revisa. El primero que se encienda se pone al día con los Episodios atrasados.

## Comprobado el 2026-12-23

Con el prototipo de `prototype/jkanime-spike` (Electron 45, Windows) y una persona resolviendo el reto:

- **La sesión se reutiliza.** El Usuario pasa la Verificación anti-bots en una ventana visible y normal de Electron. Las ventanas ocultas con la misma partición persistente leen después sin reto. La cookie `cf_clearance` se guarda cerca de un año, pero lo que vale lo decide Cloudflare (ver abajo).
- **Una petición HTTP directa no sirve.** `session.fetch`, con esas mismas cookies, recibe un 403. Las páginas de jkanime se leen siempre con un `BrowserWindow`.
- **Un navegador automatizado no pasa el reto.** El navegador integrado de Claude, controlado por CDP, no lo pasó. La app no usa `webContents.debugger` en las ventanas de jkanime ni cambia el user agent, y nunca intenta resolver ni evitar la verificación.

**Cuánto dura (comprobado el 2026-12-25, con jkanime real).** Pasada a las 13:21, a las 13:28 no se pedía y antes de las 14:00 se volvió a pedir, con la app abierta todo el rato. Encaja con los 30 minutos que [Cloudflare pone por defecto](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/challenge-passage/), aunque cada sitio puede cambiarlo. Así que una Revisión, cada 4 horas, casi siempre la encuentra caducada si tiene que leer jkanime. El dueño decidió dejarlo así: no se espacian las lecturas ni los avisos.

Por eso el Navegador de jkanime (`apps/desktop/src/main/sitios`) carga cada página en una ventana oculta y, si aparece el reto, espera a que el Usuario lo resuelva en una sola ventana visible.

## Excepción: los reproductores de jkanime

Los reproductores propios de jkanime solo funcionan dentro de la página del Episodio, y hay que pulsar en ella y escuchar su red mientras sigue abierta. El Navegador entrega el HTML y cierra la ventana, así que las Descargas (`apps/desktop/src/main/descargas/reproductores.ts`) cargan esa página en una ventana oculta suya, con la misma partición y la misma configuración de seguridad (`createForeignWindow`).

Lo demás de esta decisión vale igual: si esa página o un reproductor piden el reto, el Usuario lo resuelve en la única ventana visible del Navegador. La cola no lo espera: el Episodio se aparta, se le notifica una sola vez, y al pasarlo vuelve a su lugar en la cola. Si después de pasarlo un reproductor lo vuelve a pedir en la misma Descarga, se sigue sin él, para no pedirlo sin fin.

## AnimeAV1 se lee igual (F6)

AnimeAV1, el Sitio principal desde el [ADR 0008](0008-animeav1-principal-jkanime-de-respaldo.md), respondió sin pedir ninguna verificación. Aun así se lee como jkanime, con ventanas ocultas y una sesión propia: hay un solo camino para todos los Sitios, y si algún día la pide, la app ya sabe esperar a que el Usuario la pase. La sesión de jkanime es la misma de antes, para no perder la verificación ya pasada.
