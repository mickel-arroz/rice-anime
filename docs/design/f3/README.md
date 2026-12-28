# Diseños de F3: Descargas

Diseño aprobado por el dueño del proyecto el 2026-12-24, avisos incluidos, para el spec F3 (#14) y sus tickets (#15 a #20).

- **`prototipo.html`**: prototipo navegable. Se abre con doble clic, sin instalar nada ni conexión. La barra amarilla cambia de escenario y no es parte del diseño. La Descarga avanza sola y los botones funcionan, con datos inventados.
- **`capturas/`**: cada escenario como imagen, a 1100 × 720, con el mismo número que en la barra. Las que terminan en `-completa` muestran la pantalla entera, sin recortar.
- **`implementado/`**: los mismos estados en la app, con el mismo número y datos de prueba; las que terminan en `-claro` son el tema claro. `00-entrada` es la pantalla de entrada de F1 con las casillas nuevas. Faltan la 38 (notificaciones del sistema) y la 39 (lámina), que no son pantallas de la app. La 42 (sin internet) solo está aquí: se añadió al revisar F3.

Es referencia visual: la app lo implementa en React con los componentes de F1 y F2, no se copia tal cual. Los tokens, los radios, el foco y las reglas de [`f1`](../f1/README.md) y [`f2`](../f2/README.md) siguen vigentes, salvo los colores de las casillas, que se redefinen aquí.

## Idea

Una casilla es un sitio para un archivo: **vacía mientras espera, se llena al bajar y queda rellena cuando el Episodio está en esta PC**. La misma casilla sale en "Estoy viendo", en el Detalle, en el pie y, en grande, en Descargas.

## Cómo se eligió

Se compararon tres variantes: pie y pantalla con listas (A), tablero por Anime (B) y columna fija (C). El dueño eligió el 2026-12-24 la A con el tablero de la B. Las tres están en la rama `prototype/f3-pantallas`, en `docs/design/f3/variantes/`.

## Estructura

Sigue siendo una sola pantalla, la "Mesa única" de F2, con tres piezas nuevas:

| Pieza | Dónde | Contenido |
|---|---|---|
| Pie de Descargas | Abajo, fijo, siempre a la vista | La Descarga en curso, cuántas hay en cola, cuántas fallaron y "Ver Descargas" |
| Descargas | En la columna principal, en lugar de "Estoy viendo", como los resultados de una búsqueda | La Descarga en curso, las fallidas y un tablero por Anime |
| Ajustes | Panel derecho, el mismo del Detalle | Carpeta raíz, arriba, y "Esta PC descarga episodios" |

- **Llegar a Descargas:** con "Ver Descargas" en el pie o pulsando una notificación. Dentro de Descargas el pie no sale, porque repetiría lo mismo.
- **Llegar a Ajustes:** desde el menú del avatar, desde "Ajustes" en Descargas y desde "Activar" cuando esta PC no descarga.
- **Orden de Descargas:** en curso, Fallidas y Por Anime. Las fallidas van en lista, con su motivo a la vista, porque son lo que puede pedir algo al Usuario. Sin fallidas, el grupo no sale.
- **Tablero "Por Anime":** cubre la cola y lo reciente. Una fila por Anime con casillas; al pulsar una, debajo de su fila sale qué pasó y su botón, igual que en el Detalle.
  - **Orden de las filas:** el Anime que está bajando, después los de la cola en su orden, y después por actividad más reciente.
  - **Casillas:** todo lo pendiente o con problemas, y los últimos 8 descargados de cada Anime. El resto se ve en el Detalle, que se abre pulsando el título.
  - **Al abrir:** queda elegida la primera que falte o haya cambiado. Las que fallaron ya se explican arriba. **Desde F8** solo se abre en la que cambió: un video que se borró es lo normal, ver [`docs/design/f8/`](../f8/README.md#familias-de-las-casillas).
- **Actualizar:** hace una Sincronización. Bajo el título se dice cuándo fue la última.
- **Detalle de Anime:** las casillas se pulsan y, bajo la cuadrícula, sale qué pasó con ese Episodio y su botón. Al abrir ya hay una elegida: la primera que falló; si no, la que está bajando; si no, una que falte o haya cambiado. **Desde F8**, una que falte ya no cuenta, por lo mismo. La portada mide 104 × 148 px, para que todo quepa sin desplazarse.
- **Activar por primera vez:** al pulsar el interruptor sin Carpeta raíz se abre el selector del sistema. Con una carpeta válida se activa; si se cancela o se rechaza, sigue desactivado.

## Casillas de la cuadrícula

**Desde F8**, el aspecto cambia: valen las familias de [`docs/design/f8/`](../f8/README.md#familias-de-las-casillas). Los estados siguen siendo estos.

Sustituye a las tablas de F1 y F2. Cada aspecto tiene un solo significado, y ninguno depende solo del color. Lámina: `39-casillas.png`.

| Estado | Aspecto | Antes |
|---|---|---|
| Descargado | Relleno `#3A4690` | F1: igual. F2: "Se descargará" |
| Bajando | Borde de acento que se llena de izquierda a derecha con `#9AA8FF` | F1: "nuevo, bajando", relleno. F2: "Episodio de inicio" |
| En cola, o "Se descargará" al elegir el inicio | Solo el borde y el número, en acento | F2: relleno `#3A4690` |
| Falló | Borde y número de aviso, esquina doblada | |
| No está en la carpeta | Rayas en diagonal: queda la huella del relleno | |
| El archivo cambió | Relleno `#3A4690`, con la esquina doblada | |
| Cancelada | Borde tenue y número tachado | |
| No se descarga | Apagada | F2: igual |
| Episodio especial | Borde discontinuo | F2: igual, pero en acento desde el inicio |
| Aún no sale | Borde punteado | F1: borde continuo. F2: igual |
| **Episodio de inicio** | **Una barra a la izquierda, que se suma a cualquier estado** | F2: relleno `#9AA8FF` |

- El Episodio de inicio deja de ser un color porque no es un estado: el Episodio 9 puede ser el de inicio y, además, estar descargado.
- La casilla elegida lleva un contorno de 2 px en tinta, separado 2 px.
- La leyenda muestra solo los estados que hay en la cuadrícula.
- Mientras se busca el enlace, o si no se sabe el tamaño, la casilla no se llena: pulsa. Con "reducir movimiento" se queda quieta, y el texto lo dice igual.
- **Cambia una pantalla de F1:** en el login, la casilla "Aún no sale" pasa de borde continuo a punteado, porque el borde continuo ahora es "En cola".

### Tokens

| Token | Claro | Oscuro | |
|---|---|---|---|
| `--episodio-downloaded` | `#3A4690` | igual | Texto `#E8EAF6`. Como en F1 |
| `--episodio-downloading` | `#9AA8FF` | igual | Texto `#10132A`. Sustituye a `--episodio-new` |
| `--episodio-queued` | `#3346C8` | `#9AA8FF` | |
| `--panel-alert` | `#F2C063` | igual | El borde de la tarjeta en curso y la esquina de "El archivo cambió" |
| `--episodio-problem` | `#8A5200` | `#F2C063` | Los de `--alert` |
| `--episodio-faint` | `#6B7190` | `#7E87BF` | Bordes discontinuos y punteados |
| `--episodio-off` | `rgb(22 26 51 / 6%)` | `rgb(255 255 255 / 8%)` | |

El panel de la cuadrícula y el de la Descarga en curso son oscuros en los dos temas: su contenido usa siempre la columna "Oscuro" (`color-scheme: dark`).

## Avisos

Cada aviso tiene un solo dueño:

1. **Franja de estado:** jkanime, la Revisión y la conexión con la API. Como en F2.
2. **Pie de Descargas, o la tarjeta "en curso" si se está en Descargas:** lo que frena a la cola.
3. **Junto al Episodio:** lo que le pasó a ese Episodio, en Descargas y en el Detalle, con las mismas palabras.
4. **Notificación del sistema:** solo al terminar bien, al fallar o al quedarse parada la cola.

### La Descarga en curso

| Situación | Texto | Botón | Captura |
|---|---|---|---|
| Buscando el enlace | "Buscando el enlace del video. Servidor de video 2 de 5" | Cancelar | `05` |
| Bajando | "46 %, a 4,8 MB/s. 143 MB de 310 MB. Quedan unos 35 s" | Cancelar | `01`, `04` |
| Reanudada | Lo mismo, y "Siguió desde el 46 %, donde se quedó al cerrar la app" | Cancelar | `17` |
| Sin tamaño conocido | "142 MB, a 4,8 MB/s. Este Servidor de video no dice cuánto pesa el archivo" | Cancelar | `06` |
| Verificando | "Comprobando el archivo" | | `07` |

### Esperas: la cola sigue sola

| Situación | Texto | Botón | Captura |
|---|---|---|---|
| Reintento automático | "Se cortó la conexión. Reintento 2 de 3 en 40 s. Seguirá desde el 46 %" | Cancelar | `12` |
| Verificación pendiente | "jkanime pide una verificación. La Descarga espera a que la pases" | Pasar verificación | `13`, `41` |
| Sin espacio | "No queda espacio en D:. Faltan 26 MB para este Episodio" | Comprobar de nuevo | `14`, `40` |
| La Carpeta raíz no está | "No encontramos la Carpeta raíz. Si es un disco externo, conéctalo" | Cambiar carpeta | `15` |
| Sin internet | "No hay conexión a internet. La cola sigue sola cuando vuelva" | Comprobar de nuevo | `42` |
| Sin conexión con la API | "Lo que ya está en cola sigue bajando. “Reintentar” y “Volver a descargar” vuelven cuando haya conexión con la API" | Desactivados | `16`, `35` |

### Descargas fallidas

Debajo del título se dice una sola vez: "Se intentan otra vez después de la próxima Revisión, en 1 h 50 min". Captura: `18`. Un archivo ajeno espera a que el Usuario lo mueva, y no se promete que vuelva solo:

- Si todas son de un archivo ajeno: "Se intentan otra vez cuando muevas el archivo y pulses su botón".
- Si solo algunas: "Se intentan otra vez después de la próxima Revisión, en 1 h 50 min, salvo las de un archivo que no creó la app: esas esperan a que lo muevas".

Desde F4, lo que se pidió a mano de un Anime que no sigues tampoco vuelve solo:

- Si ninguna vuelve sola: "Se intentan otra vez cuando pulses su botón".
- Si solo algunas: "…, salvo las de Animes que no sigues: esas esperan a que pulses su botón". Con las dos cosas, "…, salvo las de un archivo que no creó la app o de Animes que no sigues: esas esperan a que pulses su botón".

| Motivo | Texto | Botón |
|---|---|---|
| Sin enlace | "Ningún Servidor de video dio un enlace. Probamos los 5 que tiene jkanime para este Episodio" | Reintentar |
| Red | "Se cortó la conexión. Pasó en los 4 intentos. La próxima vez sigue desde el 71 %" | Reintentar |
| jkanime no responde | "jkanime no respondió. El sitio puede estar caído" | Reintentar |
| Verificación de los reproductores | "jkanime pidió otra vez la verificación. Sin ella no pudimos abrir sus reproductores, y los demás Servidores de video no dieron un enlace" | Reintentar |
| Tamaño distinto | "El archivo llegó incompleto. Pesa menos de lo que anunció el Servidor de video" | Reintentar |
| Sin permiso | "Windows no dejó escribir en la carpeta. Revisa los permisos de…" | Reintentar |
| Archivo ajeno | "Ya hay un archivo que no creó la app. Es 05.mkv y no lo vamos a sobrescribir. Muévelo o cámbiale el nombre, y reintenta" (`32`) | Reintentar |
| Ruta demasiado larga | "La ruta es demasiado larga para Windows. Elige una Carpeta raíz más corta" | Cambiar carpeta |
| jkanime cambió su página | "…Reintentar no lo arregla: hace falta una versión nueva de rice-anime" | Ninguno |

### Después de descargar

| Situación | Texto | Botón | Captura |
|---|---|---|---|
| Descargado | "Bajó hoy, 20:44" y la ruta | Volver a descargar | `08`, `19` |
| Ya estaba | "Ya estaba en el disco" y la ruta | Volver a descargar | `19`, `31` |
| Descargado, pero falló volver a descargarlo | Lo mismo, y "Volver a descargarlo falló" con el motivo. Sale también en Fallidas | Volver a descargar | |
| Falta | "No está en la carpeta. Se borró o se movió. No se baja solo otra vez" | Volver a descargar | `19`, `29` |
| Cambió de tamaño | "El archivo cambió. Ya no pesa lo mismo que cuando lo bajamos" | Volver a descargar | `19`, `30` |
| Cancelada | "La cancelaste. No se baja sola otra vez" | Reintentar | `19`, `33` |

### Vacíos y carga

| Situación | Texto | Captura |
|---|---|---|
| Esta PC no descarga | "Esta PC no descarga episodios" + "Activar", en el pie, en Descargas y en el Detalle | `03`, `10`, `34` |
| Sin Animes seguidos | "Todavía no hay nada que descargar" y cómo empezar | `09` |
| Nada pendiente | "Al día. Esta PC tiene todos los Episodios que le tocan" | `08` |
| Cargando | Skeleton con la forma de lo que viene | `02`, `11`, `37` |
| Sincronizando | El botón dice "Actualizando". Sigue lo de la última vez; "Buscando qué le toca a esta PC", solo para lectores (F8) | |

### Ajustes

| Situación | Texto | Captura |
|---|---|---|
| Sin carpeta | "Sin elegir", con "Elegir carpeta" como botón principal. El interruptor está desactivado: "Para activarlo, elige antes la Carpeta raíz." La carpeta va antes que el interruptor (pedido el 2026-12-25; las capturas muestran el orden anterior) | |
| Desactivado | "Baja lo que salga desde que lo actives, no lo anterior" | `20` |
| Activado | Desde cuándo, y qué pasa al desactivarlo | `21` |
| Carpeta del sistema | "No se puede usar C:\Program Files\Anime. Es una carpeta de Windows y la app no escribe en ellas" | `22` |
| Raíz de un disco | "No se puede usar E:\\. Es la raíz de un disco. Crea una carpeta dentro y elige esa" | `23` |
| Sin permiso | "Windows no deja escribir en esa carpeta. Elige otra" | |
| Carpeta cambiada | "Lo que ya bajaste sigue en D:\Anime: la app no mueve archivos. Esos Episodios saldrán como “No está en la carpeta” y no se bajarán solos otra vez" | `26` |
| Guardando | "Guardando", con el interruptor desactivado | |
| No se guardó | "No pudimos guardar el cambio" + "Reintentar" | `24` |
| Sin conexión | El interruptor se desactiva. La carpeta sí se puede cambiar, porque es local | `25` |

Una carpeta rechazada nunca quita la que ya había: el aviso termina en "Seguimos en D:\Anime". En macOS y Linux, "Windows" se cambia por el nombre del sistema.

### Notificaciones del sistema

Captura: `38`. Al pulsar cualquiera se abre Descargas.

| Título | Texto |
|---|---|
| "Episodio descargado" | "Faro de Sal, Episodio 11" |
| "Descarga fallida" | El Anime, el número y el motivo |
| "No queda espacio en D:" | "La cola espera. Libera espacio y sigue sola" |
| "No encontramos la Carpeta raíz" | "D:\Anime no está. Si es un disco externo, conéctalo" |

Sin internet no hay notificación: vuelve solo, y puede ir y venir.

## Accesibilidad

- Cada casilla dice su estado a los lectores de pantalla: "Episodio 5, Descarga fallida".
- La franja, el pie y la tarjeta en curso anuncian los cambios de etapa, no cada porcentaje.
- Los rechazos en Ajustes usan `role="alert"`; el interruptor, `role="switch"`.

## Cambios al spec, aprobados con el diseño

1. **Una Descarga cancelada no vuelve sola.** Solo vuelve con "Reintentar". Si no, el Episodio le seguiría tocando al Dispositivo, volvería en la siguiente Sincronización y "Cancelar" no serviría.
2. **Sin espacio, o sin la Carpeta raíz, la cola espera** y sigue sola al arreglarse. La Descarga no queda fallida: si lo hiciera, las demás de la cola fallarían una tras otra, con una notificación cada una.
3. **Dos notificaciones más,** una para cada una de esas dos esperas.
4. **Sin internet, la cola también espera.** Se añadió al revisar F3, por la misma razón que el punto 2. Que falle un solo Servidor de video, o jkanime con internet disponible, sigue la tabla de fallidas.
