# Configurar rice-anime paso a paso

Esta guía es para el dueño del repo. No hace falta haber usado antes Google Cloud, Turso ni Cloudflare. Los comandos son para **Windows con PowerShell**.

- **Parte A**: probar el inicio de sesión en tu PC. Solo necesita Google. Unos 20 minutos.
- **Parte B**: poner la API en internet. Necesita Google, Turso y Cloudflare. Unos 45 minutos.

Haz primero la parte A: si algo falla, es más fácil encontrarlo ahí.

## Antes de empezar

### Qué es cada servicio y cuánto cuesta

| Servicio | Para qué lo usa rice-anime | Plan | ¿Pide tarjeta? |
|---|---|---|---|
| **Google Cloud** | Es donde Google da permiso a una app para usar "Iniciar sesión con Google" | Gratis; no se activa la facturación | No para esto. Si te ofrece una prueba gratuita con tarjeta, ignórala |
| **Turso** | Guarda la base de datos en internet: Usuarios, sesiones y Dispositivos | [Free](https://turso.tech/pricing): 5 GB y 10 millones de filas escritas al mes | No |
| **Cloudflare Workers** | Ejecuta la API en internet sin tener una PC encendida | [Free](https://developers.cloudflare.com/workers/platform/limits/): 100.000 peticiones al día y 10 ms de CPU por petición | No |

Los planes pueden cambiar. Si un panel te pide una tarjeta, no la pongas: revisa que sigas en el plan gratuito.

### Reglas para los secretos

Un **secreto** es un valor que da acceso a tus datos, como una contraseña. En esta guía los marco con 🔒.

- Pégalos solo en los archivos que indica la guía. No los mandes por chat, no los subas a GitHub y no los escribas dentro de un comando: PowerShell guarda el historial.
- Los archivos `.env` y `.env.production` ya están excluidos de Git. Los que terminan en `.example` sí se suben: **no escribas valores en ellos**.

### Cómo leer los pasos

- Los nombres de botones de Google van en inglés, y los enlaces llevan `hl=en` para que el panel salga igual. Si te sale en español, el orden es el mismo.
- Los paneles cambian. Si un botón no se llama igual, busca el más parecido en la misma página.
- `<tu-subdominio>` y similares se reemplazan enteros, con los signos `<` y `>` incluidos.

### Asistente opcional

Un asistente hace el mismo recorrido: abre cada página, te pide los valores y los guarda en su sitio. No es obligatorio; esta guía basta por sí sola. Usa Git Bash, que se instala con [Git para Windows](https://git-scm.com/download/win). Desde PowerShell, en la carpeta del repo:

```powershell
& "C:\Program Files\Git\bin\bash.exe" scripts/configurar-f1.sh local        # parte A
& "C:\Program Files\Git\bin\bash.exe" scripts/configurar-f1.sh produccion   # parte B
```

No escribas solo `bash`: en Windows eso abre WSL, que es otra cosa. Al pegar un secreto no se ve nada en pantalla; es normal. Puedes cortarlo con `Ctrl+C` y volver a empezar: recuerda lo que ya guardaste.

---

## Parte A: probar el inicio de sesión en tu PC

En esta parte la API y la base de datos corren en tu computadora. Lo único externo es Google.

### A1. Comprobar las herramientas

**Qué es:** Node ejecuta el código y pnpm instala las piezas que usa.

1. Abre PowerShell: tecla Windows, escribe `PowerShell` y pulsa Enter.
2. Escribe:

   ```powershell
   node --version
   pnpm --version
   ```

**Funcionó si** ves `v24.18.0` o una versión 24 más nueva, y `11.9.0`.

| Error | Solución |
|---|---|
| `node` no se reconoce, o no es la 24 | Instala Node 24 desde <https://nodejs.org/es/download> y abre PowerShell de nuevo |
| `pnpm` no se reconoce | Escribe `npm install -g pnpm@11.9.0` y abre PowerShell de nuevo |
| "la ejecución de scripts está deshabilitada en este sistema" | Usa `pnpm.cmd` en lugar de `pnpm` en todos los comandos (y `npm.cmd` en lugar de `npm`) |

### A2. Preparar el código

1. Ve a la carpeta donde está el repo. Cambia la ruta por la tuya:

   ```powershell
   cd "$HOME\Documents\GitHub\rice-anime"
   ```

2. Trae el código que incluye esta guía e instala las dependencias:

   ```powershell
   git pull
   pnpm install
   ```

**Funcionó si** termina con `Done in …`. Todos los comandos que siguen se escriben **en esta carpeta**.

### A3. Crear el proyecto de Google para desarrollo

**Qué es:** un "proyecto" es una carpeta dentro de Google Cloud. Google pide [proyectos separados](https://developers.google.com/identity/protocols/oauth2/production-readiness/policy-compliance) para pruebas y para producción, así que este es solo para tu PC.

1. Abre <https://console.cloud.google.com/projectcreate?hl=en> y entra con tu cuenta de Google.
2. La primera vez pide aceptar los términos de Google Cloud: acéptalos para seguir. También exige la [verificación en dos pasos](https://docs.cloud.google.com/docs/authentication/mfa-requirement); si te la pide, actívala en <https://myaccount.google.com/signinoptions/two-step-verification> y vuelve.
3. En **Project name** escribe:

   ```text
   rice-anime-dev
   ```

4. Deja lo demás como está (**No organization**) y pulsa **Create**.
5. Espera unos segundos. Arriba a la izquierda, junto al logo de Google Cloud, abre el selector de proyectos y elige **rice-anime-dev**.

**Funcionó si** el selector de arriba dice `rice-anime-dev`. Míralo en cada paso de Google: el error más común es estar en otro proyecto.

### A4. Registrar la app en Google

**Qué es:** los datos que Google muestra cuando pregunta "¿quieres entrar en esta app?".

1. Abre <https://console.cloud.google.com/auth/overview?hl=en>.
2. Pulsa **Get started**.
3. **App Information**: en **App name** escribe `rice-anime`, en **User support email** elige tu correo y pulsa **Next**.
4. **Audience**: elige **External** y pulsa **Next**. "External" significa cualquier cuenta de Google. No elijas Personal: no se puede cambiar después y solo te dejaría entrar a ti.
5. **Contact Information**: escribe tu correo y pulsa **Next**.
6. **Finish**: marca la casilla de la política de datos de usuario, pulsa **Continue** y luego **Create**.

**Funcionó si** el menú de la izquierda muestra **Branding**, **Audience**, **Clients** y **Data Access**.

### A5. Elegir los permisos

**Qué es:** qué datos puede pedir la app. rice-anime solo pide nombre, correo y foto.

1. Abre <https://console.cloud.google.com/auth/scopes?hl=en> (**Data Access**).
2. Pulsa **Add or remove scopes**.
3. Marca solo estos tres:
   - `.../auth/userinfo.email`
   - `.../auth/userinfo.profile`
   - `openid`
4. Pulsa **Update** y después **Save**.

**No hay que agregar usuarios de prueba.** El proyecto queda en estado "Testing", que normalmente limita la entrada a una lista de personas. Pero Google [hace una excepción](https://support.google.com/cloud/answer/15549945) para las apps que solo piden estos tres permisos: entra cualquiera, sin lista, sin aviso de app no verificada y sin que el permiso caduque a los 7 días. Si agregas otro permiso, la excepción deja de valer.

### A6. Crear el cliente OAuth

**Qué es:** el "usuario y contraseña" con el que la API se identifica ante Google.

1. Abre <https://console.cloud.google.com/auth/clients?hl=en>.
2. Pulsa **Create client**.
3. **Application type**: elige **Web application**. No elijas "Desktop app": quien habla con Google es la API, no la app de escritorio.
4. **Name**: escribe `rice-anime local`.
5. Deja vacío **Authorized JavaScript origins**.
6. En **Authorized redirect URIs** pulsa **Add URI** y pega exactamente:

   ```text
   http://localhost:8787/api/auth/callback/google
   ```

7. Pulsa **Create**. **No cierres la ventana que aparece**: el secreto [solo se muestra completo una vez](https://support.google.com/cloud/answer/15549257).

Muestra dos valores para el paso A7:

| Valor | Cómo se ve | ¿Secreto? |
|---|---|---|
| **Client ID** | `123456-abc.apps.googleusercontent.com` | No |
| **Client secret** | Suele empezar por `GOCSPX-` | 🔒 Sí |

### A7. Guardar los valores en tu PC

1. Crea el archivo a partir del ejemplo y ábrelo en el Bloc de notas:

   ```powershell
   Copy-Item apps/api/.env.example apps/api/.env
   notepad apps/api/.env
   ```

   Si ya tenías un `apps/api/.env`, no escribas la primera línea: lo reemplazaría.

2. Pega cada valor justo después del `=`, sin espacios:

   ```text
   GOOGLE_CLIENT_ID=<pega aquí el Client ID>
   GOOGLE_CLIENT_SECRET=<pega aquí el Client secret>
   ```

3. Guarda con `Ctrl+S`, cierra el Bloc de notas y cierra la ventana de Google.

**Funcionó si** `git status` **no** nombra el archivo `apps/api/.env`.

| Error | Solución |
|---|---|
| Cerraste la ventana sin copiar el secreto | En **Clients**, abre `rice-anime local`, agrega un secreto nuevo (**Add secret**), cópialo y borra el anterior |
| El archivo quedó como `.env.txt` | Cámbiale el nombre: `Rename-Item apps/api/.env.txt .env` |

### A8. Arrancar y entrar

1. En PowerShell, arranca la API y **deja la ventana abierta**:

   ```powershell
   pnpm dev:api
   ```

   **Funcionó si** dice `API local en http://localhost:8787` y **no** dice "Faltan GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET".

2. Abre **otra** ventana de PowerShell, ve a la misma carpeta (paso A2.1) y arranca la app. La primera vez descarga Electron y tarda un poco:

   ```powershell
   pnpm dev:desktop
   ```

3. En la app, pulsa **Iniciar sesión con Google**. Se abre tu navegador.
4. Elige tu cuenta y acepta.
5. El navegador pregunta si quieres abrir **Electron**. Acepta: así vuelve el resultado a la app.

**Funcionó si** la app muestra "Hola," con tu nombre, tu foto y una tarjeta con esta computadora.

Para apagar todo, pulsa `Ctrl+C` en las dos ventanas.

| Error | Causa y solución |
|---|---|
| Google dice `Error 400: redirect_uri_mismatch` | La URI de A6 no es idéntica. Revisa `http` (sin `s`), el puerto `8787` y que no haya una barra al final. Los cambios tardan de 5 minutos a unas horas |
| Google dice `Error 401: invalid_client` | El Client ID está mal copiado en `apps/api/.env`. Corrígelo y reinicia la API |
| Google dice `Error 403: access_denied`, app en pruebas | Hay un permiso de más en A5. Deja solo los tres. Si sigue, agrega tu correo en [**Audience**](https://console.cloud.google.com/auth/audience?hl=en) → **Test users** → **Add users** |
| La app dice "No se pudo iniciar sesión con Google" tras aceptar | Suele ser el Client secret. Corrígelo, reinicia la API y mira el error en su ventana |
| La app dice "Faltan sus credenciales" | `apps/api/.env` no existe, está incompleto o la API arrancó antes de guardarlo. Reiníciala |
| La app dice "No se pudo conectar con la API" o "Sin conexión" | La ventana de `pnpm dev:api` está cerrada o muestra un error |
| `EADDRINUSE` al arrancar la API | Ya hay otra API usando el puerto 8787. Ciérrala |
| La app dice "el navegador solo puede volver a la app instalada" | Estás en macOS o Linux. Ahí el login con Google solo funciona con la app instalada |
| Aceptaste pero la app no cambia | El navegador bloqueó el enlace. Vuelve a la app, pulsa **Abrir el navegador otra vez** y acepta abrir Electron |

Haz ahora las [comprobaciones manuales](#comprobaciones-manuales) con la app local. Si todo va bien, pasa a la parte B.

---

## Parte B: poner la API en producción

### El orden importa

Hay tres cosas que dependen unas de otras: Google necesita la dirección de la API, la API necesita los datos de Google, y la dirección parece no existir hasta desplegar. Se resuelve porque **la dirección se sabe antes de desplegar**. Siempre es:

```text
https://rice-anime-api.<tu-subdominio>.workers.dev
```

`rice-anime-api` está fijo en `apps/api/wrangler.jsonc`, y el subdominio se elige al preparar Cloudflare. Por eso el orden es: base de datos (B2) → subdominio (B3 y B4) → Google (B5) → tablas (B6) → desplegar una sola vez (B7) → compilar la app (B8).

### B1. Crear el archivo de valores de producción

**Qué es:** un archivo que solo existe en tu PC, con los seis valores que necesita la API en internet. Los comandos de B6 y B7 lo leen.

1. Crea el archivo y ábrelo:

   ```powershell
   Copy-Item apps/api/.env.production.example apps/api/.env.production
   notepad apps/api/.env.production
   ```

2. Déjalo abierto. En los pasos siguientes pegas cada valor **entre las comillas simples**, sin espacios.

3. Genera la clave 🔒 `BETTER_AUTH_SECRET`. Este comando crea una al azar y la deja en el portapapeles, sin mostrarla:

   ```powershell
   node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64url'))" | Set-Clipboard
   ```

4. En el Bloc de notas, pon el cursor entre las comillas de `BETTER_AUTH_SECRET=''`, pega con `Ctrl+V` y guarda con `Ctrl+S`.

**Funcionó si** entre las comillas hay 43 letras, números, guiones o guiones bajos. Esta clave protege el inicio de sesión; no se usa en ningún otro sitio y no hay que recordarla.

### B2. Crear la base de datos en Turso

**Qué es:** Turso guarda la base de datos en internet. Así tus datos no dependen de que una PC esté encendida.

> Turso solo documenta su herramienta de terminal, que en Windows necesita WSL. Por eso usamos su página web. Los nombres de los botones vienen de guías de terceros y pueden variar un poco.

1. Abre <https://app.turso.tech/signup> y crea la cuenta. Lo más simple es entrar con GitHub. Si pregunta el plan, elige **Free**.
2. Si te pide un **grupo**, pulsa **Create Group**, ponle `default` y elige la región más cercana a ti. El grupo solo decide en qué lugar del mundo vive la base.
3. Pulsa **Create Database**. En el nombre escribe:

   ```text
   rice-anime
   ```

   Elige el grupo anterior. Si te deja elegir el motor, elige **libSQL**, no "Turso Database" ni nada que diga "beta".
4. Abre la base `rice-anime`. Copia su **URL**, que empieza por `libsql://`, y pégala en `TURSO_DATABASE_URL=''`. Si la que copias empieza por `https://`, también sirve. No es una contraseña, pero no hace falta compartirla.
5. En la misma página pulsa **Create Token** (o **Get Token** / **Generate Token**). Elige que no caduque (**Never**) y permiso de lectura y escritura (**Read & Write** o **Full Access**).
6. Copia el token 🔒, que es largo y suele empezar por `eyJ`, y pégalo en `TURSO_AUTH_TOKEN=''`. Puede que solo se muestre una vez.
7. Guarda el archivo.

**Funcionó si** los dos valores están en el archivo. Se comprueban de verdad en B6.

| Error | Solución |
|---|---|
| Perdiste el token | Crea otro igual y usa el nuevo |
| Creaste el token de solo lectura | B6 fallará al crear las tablas. Crea otro con lectura y escritura |
| Te dio un "Platform API token" | Ese es para administrar la cuenta. El que hace falta se crea dentro de la base `rice-anime` |

### B3. Crear la cuenta de Cloudflare y conocer tu subdominio

**Qué es:** Cloudflare ejecuta la API. A cada programa lo llama **Worker** y le da una dirección gratuita que termina en `workers.dev`.

1. Abre <https://dash.cloudflare.com/sign-up>, escribe tu correo y una contraseña, y pulsa **Create Account**.
2. Abre el correo que te manda Cloudflare y confirma tu dirección. Sin eso no podrás desplegar.
3. Si te pide agregar un dominio o elegir un plan de pago, sáltalo: no hace falta.
4. Abre <https://dash.cloudflare.com/?to=/:account/workers-and-pages> (**Workers & Pages**).
5. Busca **Your subdomain**. Verás algo como `ana.workers.dev`. Si quieres otro nombre, pulsa **Change** ahora: cambiarlo después obliga a repetir varios pasos. Si te pide elegir uno porque no tienes, elígelo.

**Funcionó si** sabes cuál es tu subdominio: la parte **antes** de `.workers.dev`.

### B4. Escribir la dirección de la API

1. Arma tu dirección. Si tu subdominio es `ana`, es `https://rice-anime-api.ana.workers.dev`. **Sin barra al final.**
2. Pégala en `BETTER_AUTH_URL=''` de `apps/api/.env.production` y guarda.
3. Pega **la misma** en el archivo de la app de escritorio, entre las comillas de `MAIN_VITE_API_URL=''`, y guarda:

   ```powershell
   Copy-Item apps/desktop/.env.production.example apps/desktop/.env.production
   notepad apps/desktop/.env.production
   ```

**Qué es cada una:** `BETTER_AUTH_URL` le dice a la API cuál es su propia dirección, para que Google sepa a dónde volver. `MAIN_VITE_API_URL` le dice a la app con qué API hablar. Ninguna es secreta. La dirección todavía no abre nada: es normal hasta B7.

### B5. Crear el proyecto de Google para producción

**Qué es:** lo mismo que hiciste en la parte A, pero con la dirección pública.

1. Repite **A3** con este nombre de proyecto, y elígelo en el selector de arriba:

   ```text
   rice-anime
   ```

2. Repite **A4** y **A5** igual, con el proyecto `rice-anime` elegido.
3. Abre <https://console.cloud.google.com/auth/branding?hl=en>. En **Authorized domains** pulsa **Add domain**, escribe tu subdominio completo, sin `https://` ni `rice-anime-api`, y pulsa **Save**:

   ```text
   <tu-subdominio>.workers.dev
   ```

4. Repite **A6** con estos cambios:
   - **Name**: `rice-anime produccion`
   - **Authorized redirect URIs**: tu dirección de B4 seguida de `/api/auth/callback/google`

   ```text
   https://rice-anime-api.<tu-subdominio>.workers.dev/api/auth/callback/google
   ```

5. Copia el **Client ID** en `GOOGLE_CLIENT_ID=''` y el **Client secret** 🔒 en `GOOGLE_CLIENT_SECRET=''` de **`apps/api/.env.production`**. No los mezcles con los de `apps/api/.env`.
6. Guarda y cierra el Bloc de notas.

**Funcionó si** los seis valores de `apps/api/.env.production` están completos.

| Error | Solución |
|---|---|
| Google no acepta el dominio en **Authorized domains** | Déjalo vacío y crea el cliente. Si entonces se queja del dominio, revisa que no tenga errores de escritura |
| Pide página de inicio o política de privacidad | Solo hacen falta para publicar la app (ver abajo). Déjalas vacías |

**¿Hay que pulsar "Publish app"?** No hace falta. En "Testing" ya puede entrar cualquier persona, por la excepción explicada en A5. Publicar sirve para que Google muestre el nombre y el logo de la app; mientras tanto puede mostrar solo el dominio. Para eso pide una página web y una política de privacidad en un dominio tuyo.

### B6. Crear las tablas en Turso

**Qué es:** la base está vacía. Las "migraciones" son los archivos del repo que crean sus tablas.

```powershell
pnpm db:migrate:production
```

**Funcionó si** termina con `Base de producción al día. Tablas:` y una lista que empieza por `account` y termina en `verification`. Se puede repetir sin riesgo: solo aplica lo que falte.

| Error | Solución |
|---|---|
| `No existe …\.env.production` | Falta el paso B1 |
| `Revisa …\.env.production:` y una lista | Dice qué valor falta o está mal escrito. Corrígelo y repite |
| Dice `401` | El token es incorrecto o de otra base. Repite B2.5 y B2.6 |
| `getaddrinfo ENOTFOUND` o `fetch failed` | La URL está mal copiada o no hay internet |

### B7. Desplegar la API

**Qué es:** "desplegar" es subir la API a Cloudflare. El mismo comando sube los seis valores como secretos del Worker, cifrados.

1. Conecta tu PC con tu cuenta de Cloudflare:

   ```powershell
   pnpm --filter @rice-anime/api exec wrangler login
   ```

   Se abre el navegador. Entra y pulsa **Allow** (o **Authorize**). **Funcionó si** la terminal dice `Successfully logged in`.

2. Despliega:

   ```powershell
   pnpm deploy:api
   ```

   Si pregunta por registrar un subdominio de `workers.dev`, es que B3.5 quedó pendiente: responde `y` y escribe el mismo que usaste en B4. Si aparece un aviso que recomienda la herramienta `cf`, ignóralo.

3. Al final, wrangler muestra una dirección `https://….workers.dev`. **Compárala con la de B4: tiene que ser idéntica.**

4. Comprueba que responde, con tu subdominio:

   ```powershell
   Invoke-RestMethod https://rice-anime-api.<tu-subdominio>.workers.dev/health
   ```

**Funcionó si** responde `status` y debajo `ok`. La primera vez la dirección puede tardar unos minutos en existir.

| Error | Solución |
|---|---|
| `No se desplegó` y una lista | Corrige esos valores en `apps/api/.env.production` |
| La dirección no es la de B4 | Corrige `BETTER_AUTH_URL`, `MAIN_VITE_API_URL` y la URI de Google (B5.4), y repite `pnpm deploy:api` |
| Pide verificar el correo | Abre el correo de Cloudflare de B3.2 |
| `wrangler login` no termina | Pulsa `Ctrl+C` y usa `pnpm --filter @rice-anime/api exec wrangler login --device`: te da un código para escribir en el navegador |
| `/health` responde un error 500 o 1101 | Mira el error en Cloudflare: **Workers & Pages** → `rice-anime-api` → **Observability** |

### B8. Compilar y abrir la app de producción

**Qué es:** la dirección de la API queda fija dentro de la app al compilarla. Aquí se compila y se abre desde el repo; el instalador se hace con `pnpm package:desktop` ([Instaladores](../publicar.md#instaladores)).

1. Cierra la app de desarrollo si está abierta. Usan los mismos datos y no pueden estar abiertas a la vez.
2. Escribe:

   ```powershell
   pnpm start:desktop
   ```

   Compila la app y la abre. `pnpm build:desktop` solo la compila.

**Funcionó si** la terminal dice `API de esta compilación: https://rice-anime-api.…workers.dev`, e inicias sesión como en A8. Si en la parte A dejaste la sesión abierta, la app te pide entrar de nuevo: esa sesión era de la base local.

| Error | Solución |
|---|---|
| `MAIN_VITE_API_URL: falta` | Falta el paso B4.3. La compilación se detiene para no apuntar a tu PC sin avisar |
| Google dice `redirect_uri_mismatch` | Compara la URI de B5.4 letra por letra con `BETTER_AUTH_URL` más `/api/auth/callback/google`. Los cambios tardan de 5 minutos a unas horas |
| La app dice "No se pudo iniciar sesión con Google" | Mira el error en **Observability** (B9). Suele ser el Client secret |
| "No se pudo conectar con la API" | Repite la comprobación de B7.4 |

### B9. Revisar el tiempo de CPU

**Por qué:** el plan gratuito permite **10 ms de CPU por petición**. Esperar a Turso o a Google no cuenta. Cloudflare avisa que los programas que manejan inicios de sesión suelen usar entre 10 y 20 ms, así que hay que medirlo con la API real. Tolera excesos sueltos; si son constantes, corta la petición con el error 1102.

1. Úsala unos minutos: cierra sesión, entra, y abre y cierra la app unas 20 veces.
2. En **Workers & Pages** → `rice-anime-api` → **Metrics**, busca **CPU time**. **P50** es la petición típica; **P99**, las más lentas.
3. En **Errors by outcome**, mira si aparece **Exceeded CPU limit**.
4. Para ver cada petición, abre **Observability**: el campo es `$workers.cpuTimeMs`. Los registros tardan hasta un minuto en aparecer.

| Qué ves | Qué hacer |
|---|---|
| P50 y P90 por debajo de 10 ms, sin **Exceeded CPU limit** | Nada. Es normal que la primera petición tras un rato sea más lenta |
| P90 por encima de 10 ms, sin errores | Funciona. Anótalo y vuelve a mirar en unos días |
| Aparece **Exceeded CPU limit** o el error 1102 | Abre un issue con la ruta y sus tiempos. La API ya valida la sesión sin Better Auth y prepara sus consultas al arrancar: mira si esa ruta arma la suya en cada petición |
| Lo anterior no alcanza | El plan [Workers Paid](https://developers.cloudflare.com/workers/platform/pricing/) cuesta desde 5 USD al mes, pide tarjeta y sube el límite a 30 segundos, sin cambiar código |

---

## Cambios después de la primera vez

| Qué cambió | Qué hacer |
|---|---|
| El código de la API | `pnpm deploy:api` |
| La base (hay archivos nuevos en `apps/api/migrations`) | `pnpm db:migrate:production` y **después** `pnpm deploy:api` |
| Un valor de `apps/api/.env.production` | `pnpm deploy:api` |
| La API y la app a la vez | Primero la API, y después [la versión de la app](../publicar.md#cada-vez) |
| El subdominio de Cloudflare | Repite B4, B5.3, B5.4, B7 y B8 |
| Se filtró un secreto | Crea uno nuevo donde salió el anterior, ponlo en el archivo, despliega y borra o invalida el viejo |

## Todas las variables

### Producción

Los seis primeros van en `apps/api/.env.production`, y `pnpm deploy:api` los sube como secretos del Worker.

| Variable | Qué es | De dónde sale | ¿Secreta? |
|---|---|---|---|
| `TURSO_DATABASE_URL` | Dirección de la base | Turso, B2.4 | No |
| `TURSO_AUTH_TOKEN` | Acceso total a la base | Turso, B2.5 | 🔒 Sí |
| `BETTER_AUTH_URL` | Dirección pública de la API | Se arma en B4 | No |
| `BETTER_AUTH_SECRET` | Clave que protege el inicio de sesión | Se genera en B1.3 | 🔒 Sí |
| `GOOGLE_CLIENT_ID` | Identificador del cliente de Google | Google, B5.5 | No |
| `GOOGLE_CLIENT_SECRET` | Contraseña del cliente de Google | Google, B5.5 | 🔒 Sí |
| `MAIN_VITE_API_URL` | La API con la que habla la app compilada. Va en `apps/desktop/.env.production` | La misma de `BETTER_AUTH_URL` | No |

### En tu PC

| Variable | Qué es | Dónde va | ¿Secreta? |
|---|---|---|---|
| `GOOGLE_CLIENT_ID` | El cliente de Google de desarrollo (A6) | `apps/api/.env` | No |
| `GOOGLE_CLIENT_SECRET` | Su contraseña (A6) | `apps/api/.env` | 🔒 Sí |

En tu PC la API no necesita Turso, y crea sola su dirección y su clave.

### Opcionales, para desarrollar

No hacen falta para esta guía. Se definen en la terminal antes del comando, por ejemplo `$env:PORT = "8788"`.

| Variable | Qué hace |
|---|---|
| `PORT` | Cambia el puerto de la API local (8787). También hay que cambiarlo en la URI de Google |
| `LOCAL_DB_PATH` | Cambia el archivo de la base local (`apps/api/local.db`) |
| `RICE_ANIME_API_URL` | Hace que la app sin instalar use otra API |
| `RICE_ANIME_SESSION_TOKEN` | 🔒 Entra con la sesión de prueba de `pnpm db:seed`, sin Google |
| `RICE_ANIME_SKIP_PROTOCOL` | Con `1`, la app no se registra para abrir enlaces `rice-anime://`, así que el navegador no puede volver a ella. La usan los tests |

`CI` y `ELECTRON_RENDERER_URL` también aparecen en el código, pero las definen GitHub y electron-vite. No las toques.

## Lista final: lo que solo puedes hacer tú

### Parte A

- [ ] Crear el proyecto `rice-anime-dev` en Google, con sus tres permisos (A3 a A5).
- [ ] Crear el cliente `rice-anime local` y guardar sus valores en `apps/api/.env` (A6 y A7).
- [ ] Entrar con tu cuenta en la app local (A8).

### Parte B

- [ ] Generar `BETTER_AUTH_SECRET` (B1).
- [ ] Crear la cuenta de Turso, la base `rice-anime` y su token (B2).
- [ ] Crear la cuenta de Cloudflare, confirmar el correo y elegir el subdominio (B3).
- [ ] Escribir la dirección en los dos archivos `.env.production` (B4).
- [ ] Crear el proyecto `rice-anime` y su cliente en Google (B5).
- [ ] Aplicar las migraciones en Turso (B6).
- [ ] Conectar wrangler y desplegar (B7).
- [ ] Compilar la app y entrar en producción (B8).
- [ ] Revisar el tiempo de CPU (B9).

### Sacar la primera versión

Con la parte B hecha, sigue [Publicar una versión](../publicar.md#publicar-una-versión): guarda la dirección de la API en GitHub, ensaya con una versión de prueba y publica la `1.0.0`.

### Comprobaciones manuales

Los tests usan un Google falso. Esto solo se puede comprobar con cuentas reales. Hazlo en local y repítelo en producción:

- [ ] Al entrar se ven tu nombre, tu foto y tu correo correctos.
- [ ] Al cerrar la app y volver a abrirla, sigues dentro.
- [ ] Si cancelas en la página de Google, la app lo explica y te deja intentarlo otra vez.
- [ ] Al cerrar sesión vuelves a la pantalla de login, y al reabrir la app sigues fuera.
- [ ] Al salir y volver a entrar, la tarjeta de esta computadora conserva su fecha de vinculación.
- [ ] Con la API apagada o sin internet, la app muestra un mensaje entendible al abrirla. Al volver la conexión, entra sola en un minuto o poco más.
- [ ] Con la app abierta en el inicio, apaga la API (o el internet), espera un minuto y vuelve a la ventana: arriba dice "Sin conexión" y sigues en el inicio. Al encenderla, vuelve a "Conectado" sola en un minuto o poco más.
- [ ] Si cierras sesión sin conexión, la app avisa que lo volverá a intentar. Al reabrirla con conexión, el aviso no vuelve y sigues fuera.
- [ ] Si cambias tu nombre o tu foto en Google, cierras sesión y vuelves a entrar, la app muestra los nuevos.
- [ ] Otra cuenta de Google, que no esté en ninguna lista de prueba, puede entrar y solo ve sus datos.
- [ ] `git status` no muestra ningún archivo `.env` ni `.env.production`.

En macOS y Linux el regreso del navegador a la app solo funciona con la app instalada, así que se comprueba con un instalador. Con la app sin instalar, el botón **Iniciar sesión con Google** no abre el navegador: la app explica por qué.

Si tienes una PC con Linux, falta comprobar ahí el aviso de cifrado. Entra con la sesión de prueba (`pnpm db:seed`, explicado en [Base de datos local](../desarrollo.md#base-de-datos-local)):

- [ ] Con el llavero del escritorio (GNOME Keyring o KWallet) abierto, el inicio **no** muestra ningún aviso de cifrado, y al reabrir la app sigues dentro.
- [ ] Sin llavero instalado, o con él desactivado, el inicio avisa que el cifrado es débil.
