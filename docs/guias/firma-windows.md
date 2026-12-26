# Firmar la app en Windows

La primera parte es para quien instala la app. El resto es para el dueño del repo.

## Qué hace la firma y qué no

La app se firma gratis, con un certificado **autofirmado** ([ADR 0006](../adr/0006-firma-gratuita.md)): lo crea el dueño del repo, y ninguna entidad conocida por Windows responde por él.

| Sí | No |
|---|---|
| El instalador, el desinstalador y `rice-anime.exe` llevan la firma `rice-anime`, que se ve en **Propiedades → Firmas digitales** | No quita la advertencia de SmartScreen |
| Si alguien cambia el archivo, la firma deja de corresponder | No demuestra quién lo hizo: cualquiera puede crear otro certificado que diga `rice-anime` |

En los detalles de la firma, Windows dice que no confía en el certificado. Es lo esperado. **No instales el certificado** para quitar ese mensaje: no hace falta para usar la app.

Para saber que un archivo es el publicado, bájalo solo de la [página de Releases](https://github.com/mickel-arroz/rice-anime/releases) y compara su SHA-256 con el que se publica allí:

```powershell
Get-FileHash .\rice-anime-1.2.0-win-x64.exe
```

`ffmpeg.exe`, `ffprobe.exe` y `yt-dlp.exe` van dentro tal como los publican sus autores, sin nuestra firma.

## Cómo pasar la advertencia de SmartScreen

La primera vez, Windows puede mostrar **"Windows protegió su PC"**:

1. Pulsa **Más información**.
2. Pulsa **Ejecutar de todas formas**.

Antes, el navegador puede avisar de que el archivo no se suele descargar; hay que elegir conservarlo.

Si no aparece "Ejecutar de todas formas", lo impide la configuración de esa PC: una regla de la empresa o el **Control inteligente de aplicaciones** de Windows 11. No recomendamos desactivar protecciones de Windows para instalar esta app.

---

## Crear el certificado (dueño del repo)

Se hace una vez, y tarda un minuto. Un script crea el certificado y lo guarda, con una contraseña al azar, como secretos de GitHub Actions. Nunca los escribe en el disco ni los muestra.

1. Instala [GitHub CLI](https://cli.github.com) si no lo tienes, y entra con la cuenta dueña del repo:

   ```powershell
   gh auth login
   ```

2. En la carpeta del repo:

   ```powershell
   powershell -ExecutionPolicy Bypass -File apps/desktop/scripts/firma/cargar-certificado.ps1
   ```

3. Comprueba que están los dos. GitHub muestra los nombres, nunca los valores:

   ```powershell
   gh secret list
   ```

   | Secreto | Qué es |
   |---|---|
   | `WIN_CSC_LINK` | El certificado con su clave privada, en base64 |
   | `WIN_CSC_KEY_PASSWORD` | Su contraseña |

Desde ahí, cada versión que se publique sale firmada. En la página de la ejecución de GitHub Actions, el aviso **"Windows sin firmar"** significa que faltan los secretos: la app se compila igual, sin firma.

### Preguntas

- **¿Guardo una copia?** No hace falta, y no hay ninguna: GitHub no deja leer un secreto. Si se pierde o caduca (dura diez años), corre el script otra vez. La app no comprueba el certificado de las actualizaciones, así que cambiarlo no afecta a las copias instaladas.
- **¿Y si se filtra?** Corre el script otra vez para reemplazarlo. El certificado filtrado seguirá sirviendo para firmar como `rice-anime`, pero nadie confía en él más que en uno inventado.
- **¿Cómo dejo de firmar?** `gh secret delete WIN_CSC_LINK` y `gh secret delete WIN_CSC_KEY_PASSWORD`.
- **¿Firman los PR?** No con este certificado. CI prueba la firma con uno de usar y tirar, y GitHub no entrega secretos a los PR que vienen de un fork.

### Probar la firma en tu PC

```powershell
$env:MAIN_VITE_API_URL = "https://sin-api.invalid"
pnpm --filter @rice-anime/desktop package:firma-de-prueba
$env:FIRMADO = "true"; pnpm smoke:packaged
```

Usa un certificado de usar y tirar, que no se importa a Windows, y falla si el certificado o su contraseña aparecen en la salida.

---

## Solicitar SignPath Foundation (opcional)

[SignPath Foundation](https://signpath.org) firma gratis proyectos de código abierto con un certificado suyo, en el que Windows sí confía. Aun así, SmartScreen puede advertir mientras un archivo es poco conocido. **No hay garantía de que acepten el proyecto**, y el proyecto todavía no cumple sus condiciones.

### Qué piden

Resumen de sus [condiciones](https://signpath.org/terms.html), que ellos mismos marcan como borrador (leídas en diciembre de 2026). Léelas antes de solicitar.

| Condición | Cómo está rice-anime |
|---|---|
| Licencia aprobada por la OSI, sin partes propietarias | **Falta.** El repo no tiene licencia. Elegirla es decisión del dueño |
| Versión ya publicada, en el formato que se quiere firmar | Falta publicar la primera |
| Proyecto mantenido y documentado en la página de descarga | El [README](../../README.md) y [`docs/instalar.md`](../instalar.md) |
| Verificación en dos pasos en GitHub y en SignPath | La activa el dueño |
| Roles de autores, revisores y aprobadores, y aprobar a mano cada firma | Los nombra el dueño |
| Una sección "Code signing policy" en la página del proyecto y en la de descarga, con su texto de atribución, los roles y la política de privacidad | Falta escribirla |
| Nombre y versión del producto en los archivos | Ya los llevan |
| Forma de desinstalar | El desinstalador |
| Nada que sirva para saltarse medidas de seguridad | **Riesgo:** pueden objetar que la app descarga de servidores de streaming |

### Pasos

1. Elige una licencia, publica una versión sin SignPath y añade la sección "Code signing policy".
2. Solicita desde **Apply** en [signpath.org](https://signpath.org) y espera la respuesta.
3. Si aceptan, sigue su guía para [GitHub Actions](https://docs.signpath.io/trusted-build-systems/github). Se hace con la acción `signpath/github-action-submit-signing-request@v3`, que pide los identificadores del proyecto y un token; el token va como secreto.

### Qué cambiaría en el repo

La firma está en un solo sitio, `signtoolOptions` de `apps/desktop/electron-builder.ts`, que llama a `scripts/firma/firmar.ts`. El resto del empaquetado no depende de quién firma.

- SignPath firma artefactos ya subidos a GitHub, desde el workflow. **Firmar el instalador ya terminado cambia sus bytes**: `latest.yml` y el `.blockmap` dejan de corresponder y las actualizaciones fallan. Hay que volver a generarlos después, o hacer que `firmar.ts` pida la firma de cada archivo.
- `rice-anime.exe` y el desinstalador van dentro del instalador: hay que firmarlos antes de crearlo.
- `verifyUpdateCodeSignature` puede seguir en `false`. Si se activa, tiene que ser en una versión ya firmada por SignPath, y no hay vuelta atrás: las copias instaladas desde ella rechazarán toda actualización que no lleve esa firma.
