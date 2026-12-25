# Diseños de F5: actualizaciones

Diseño aprobado por el dueño del proyecto el 2026-12-24, para el spec F5 (#27) y su ticket de actualizaciones (#32).

- **`prototipo.html`**: prototipo navegable. Se abre con doble clic. La barra amarilla cambia de escenario y no es parte del diseño. Los datos son inventados.
- **`capturas/`**: cada escenario como imagen, a 1100 × 720, con el mismo número que en la barra. Las que terminan en `-claro` son el tema claro; en `-completa`, la pantalla entera; en `-estrecha`, a 700 × 600.
- **`implementado/`**: los mismos estados en la app, con el mismo número y datos de prueba. Falta la 19, que es una notificación del sistema. Las de macOS y el `.deb` se hicieron en Windows con sus datos.

Es referencia visual: la app lo implementa en React con los componentes que ya tiene. Los tokens y las reglas de [`f1`](../f1/README.md), [`f2`](../f2/README.md), [`f3`](../f3/README.md) y [`f4`](../f4/README.md) siguen vigentes.

## Cómo se eligió

Se compararon tres variantes: en la franja (A), en el menú de la cuenta (B) y en la columna principal (C). El dueño eligió la A el 2026-12-24. Las tres están en la rama `prototype/f5-pantallas`, en `docs/design/f5/variantes/`.

## Estructura

| Pieza | Dónde | Contenido |
|---|---|---|
| Aviso | En la franja bajo la cabecera, en lugar de "Próxima Revisión" | Versión lista, versión nueva o reiniciando, con su botón |
| Actualizaciones | En Ajustes, la última tarjeta, después de Carpeta raíz | La versión, "Buscar actualizaciones" y el estado |
| Confirmar | Diálogo, como el de desvincular | Solo si hay una Descarga en curso |
| Notificación | Del sistema | Una por versión |

- **Fuera de Ajustes solo se avisa** de "lista", "versión nueva" y "reiniciando". Buscar, descargar, estar al día y los errores se ven solo en Ajustes.
- **La franja da un aviso a la vez.** La actualización puede esperar: va después de la conexión con la API, la verificación, los problemas de jkanime y la Revisión en curso, y antes de "Próxima Revisión" (`06`). "Reiniciando" va antes que todo, porque la app se está cerrando.
- El aviso no se puede cerrar: sigue hasta que se actualice. No usa el fondo de acento, que queda para lo que impide usar la app.
- Se dice "buscar" y no "revisar", porque **Revisión** es otra cosa en el [glosario](../../../GLOSSARY.md).

## Botón del tema

En la cabecera queda solo el icono del tema actual, sin texto, en un círculo de 44 × 44 px con el mismo borde. Al pasar el ratón, y para los lectores de pantalla, dice "Cambiar a tema claro" o "Cambiar a tema oscuro". Lo pidió el dueño el 2026-12-24 y sustituye al de F1.

## Reiniciar

- **La app nunca reinicia sin permiso.** Pulsar "Reiniciar para actualizar" ya es darlo.
- **Con una Descarga en curso** se explica antes qué le pasa y hay que confirmar (`02`, `11`). El foco empieza en "Ahora no" y Escape cancela; al cancelar, vuelve al botón.
- **No se promete que la Descarga siga donde iba.** Al volver a abrir se retoma, pero las listas HLS empiezan de cero, y también las de un Servidor de video que no admite rangos.

## Textos

| Situación | Texto | Botón | Captura |
|---|---|---|---|
| Al día | "Al día" "Se buscó hoy, 20:39. La app busca sola al abrirse y cada 24 horas." | | `07` |
| Buscando | "Buscando actualizaciones" "La última vez fue hoy, 20:39." Si nunca se buscó, "Es la primera vez que se busca." | | `08` |
| Descargando | "Descargando la versión 1.4.0" "46 % de 112 MB. Puedes seguir usando la app." Con una barra | | `09` |
| Lista | "La versión 1.4.0 está lista" "Reinicia la app para usarla." | Reiniciar para actualizar | `01`, `10` |
| Con una Descarga en curso | "¿Reiniciar ahora?" "Está bajando Faro de Sal, Episodio 11, y va por el 46 %. Se detiene al cerrar la app y se retoma cuando vuelva a abrirse, aunque puede que empiece de cero." | Ahora no, Reiniciar ahora | `02`, `11` |
| Reiniciando | "Reiniciando para actualizar" "La app se cierra y vuelve a abrirse sola en la versión 1.4.0." | | `03`, `12` |
| Versión nueva, macOS | "Hay una versión nueva: 1.4.0" "En macOS se instala a mano: bájala de la página de descarga y reemplaza la app." | Abrir página de descarga | `04`, `13` |
| Versión nueva, `.deb` | "Hay una versión nueva: 1.4.0" "El paquete .deb se instala a mano: bájalo de la página de descarga y ábrelo." | Abrir página de descarga | `05`, `14` |
| Versión nueva, AppImage que no puede reemplazarse (no estaba en el diseño) | "Hay una versión nueva: 1.4.0" "La app no puede reemplazar su archivo en esa carpeta: baja la nueva de la página de descarga y ponla en su lugar." | Abrir página de descarga | |
| No se pudo buscar | "No pudimos buscar actualizaciones" "Revisa tu conexión a internet. La app lo intenta otra vez al abrirse, o en 24 horas." | | `15` |
| No se pudo descargar | "No pudimos descargar la versión 1.4.0" y lo mismo | | `16` |
| Nunca se buscó | "Todavía no se ha buscado" "La app busca sola al abrirse y cada 24 horas." | | `17` |
| App sin instalar | "Versión de desarrollo" "Esta copia no se actualiza" "Corre desde el código fuente. Solo la app instalada busca actualizaciones." | | `18` |

"Buscar actualizaciones" está siempre en la tarjeta. Se desactiva mientras busca, descarga o reinicia, y en la app sin instalar.

## Añadidos después de aprobar el diseño

### En las pantallas de entrada

El dueño aprobó añadirlo el 2026-12-25, y falta que vea las capturas. Si una versión no dejara iniciar sesión, la franja no se vería y no habría forma de instalar la que lo arregla.

- Sale en el login, mientras se inicia sesión y cuando la API no responde, con el aviso que esas pantallas ya tienen y los mismos textos y botones que la franja.
- Va al final, debajo de lo que hace falta para entrar. Su botón es el secundario.
- Al reiniciar no se pregunta nada más: sin una sesión no hay Descargas en curso.
- El botón va debajo del texto: al lado lo estrecharía demasiado.

Capturas, en `implementado/`: `21-login-lista`, `22-login-reiniciando`, `23-login-nueva-macos`, `24-login-con-error` (con el error de la API a la vez), `25-iniciando-sesion` y `26-sin-conexion-lista`.

### Textos nuevos

Pendientes de que el dueño los vea.

| Situación | Texto | Botón | Captura |
|---|---|---|---|
| Se cerró para instalarla y al volver sigue la de antes | "Hay una versión nueva: 1.4.0" "No pudimos instalarla al reiniciar: bájala de la página de descarga e instálala a mano." | Abrir página de descarga | `27` |
| No se pudo buscar, con una versión lista de antes | Lo mismo que "Lista", y debajo "No pudimos buscar actualizaciones. Revisa tu conexión a internet." | Reiniciar para actualizar | `28` |
| Elegir como Carpeta raíz una de la app | "Es una carpeta de la propia app, que puede borrarse entera al actualizarla o desinstalarla. Elige otra." Antes se decía que era del sistema | | `29` |

## Notificación del sistema

Captura: `19`. No estaba en el spec; se aprobó con el diseño. Sale una vez por versión, y solo con la ventana cerrada o detrás de otra. Al pulsarla se abre la app, con el aviso en la franja: **no reinicia**.

| Sistema | Título | Texto |
|---|---|---|
| Windows y AppImage | "rice-anime 1.4.0 está lista" | "Reinicia la app cuando quieras. Las Descargas se retoman después." |
| macOS y `.deb` | "Hay una versión nueva: rice-anime 1.4.0" | "Bájala de la página de descarga." |

## Ventana estrecha

Captura: `20-cuenta-estrecha`. Por debajo de unos 750 px de ancho la cabecera se parte y el avatar pasa a la segunda línea. En el prototipo de F4 quedaba a la izquierda y su menú se abría fuera de la ventana; aquí se arregla dejándolo a la derecha (`margin-left: auto`). La app tenía el mismo fallo, y se arregló igual (`AccountMenu.module.css`).

En la tarjeta, por debajo de 560 px, "Buscar actualizaciones" pasa debajo de la versión.

## Accesibilidad

- El estado usa `role="status"`; los errores, `role="alert"`; la barra, `role="progressbar"`, sin anunciar cada porcentaje.
- El diálogo usa `role="alertdialog"`, y lo que queda detrás no recibe el foco.
