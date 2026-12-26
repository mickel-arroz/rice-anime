# Diseños de F4: Dispositivos y segundo plano

Diseño aprobado por el dueño del proyecto el 2026-12-24, para el spec F4 (#21) y sus tickets (#22 a #26).

- **`prototipo.html`**: prototipo navegable. Se abre con doble clic. La barra amarilla cambia de escenario y no es parte del diseño. Los datos son inventados.
- **`capturas/`**: cada escenario como imagen, a 1100 × 720, con el mismo número que en la barra. Las que terminan en `-completa` muestran la pantalla entera.
- **`implementado/`**: los mismos estados en la app, con el mismo número y datos de prueba; las que terminan en `-claro` son el tema claro. Faltan la 15 (notificación del primer cierre) y la 16 (icono y menú de la bandeja), que son del sistema y no pantallas de la app. Por lo mismo, la 09 muestra la app mientras el selector de carpetas está abierto, sin él. La 14 se hizo en Windows con datos de Linux.

Es referencia visual: la app lo implementa en React con los componentes que ya tiene. Los tokens, las casillas y las reglas de [`f1`](../f1/README.md), [`f2`](../f2/README.md) y [`f3`](../f3/README.md) siguen vigentes.

## Cómo se eligió

Se compararon tres variantes: marcas en la casilla (A), tabla por Episodio (B) y cambiar de Dispositivo (C). El dueño eligió la A el 2026-12-24 y añadió que el título de la cabecera lleve al inicio. Las tres están en la rama `prototype/f4-pantallas`, en `docs/design/f4/variantes/`.

## Estructura

| Pieza | Dónde | Contenido |
|---|---|---|
| Dispositivos | En la columna principal, como Descargas | Una fila por Dispositivo vinculado |
| Marcas | En cada casilla del Detalle | Una por cada otro Dispositivo: rellena si allí se descargó |
| "Descargar los que faltan aquí" | En el Detalle, encima de la cuadrícula | Cuántos faltan, cuáles y el botón |
| "Descargar también aquí" | En el Detalle, junto al Episodio elegido | Solo si otro Dispositivo lo tiene y este no |
| Iniciar con el sistema | En Ajustes, entre "Esta PC descarga episodios" y Carpeta raíz | El interruptor |

- **Llegar a Dispositivos:** desde el menú del avatar, debajo de Ajustes (`22`).
- **El título "rice-anime" de la cabecera lleva a "Estoy viendo"**, la pantalla que sale al iniciar sesión. Cierra la búsqueda, Descargas o Dispositivos, y vuelve arriba. Es un botón, con el mismo aspecto que el título de antes; al pasar el ratón toma el color de acento. Para lectores de pantalla: "rice-anime, ir a Estoy viendo".

## Dispositivos

Capturas: `01` a `06`, `19` y `20`. Primero este Dispositivo y después los demás, del visto más recientemente al que menos.

- **Fila:** nombre; "Este Dispositivo" si lo es; Activo o Inactivo, con un punto relleno o hueco; sistema; "En uso ahora" o "Visto: Hoy, 18:20"; y "Descarga episodios" o "No descarga episodios".
- **Botones:** "Renombrar" en todos. "Desvincular" en todos menos en este.
- **Renombrar:** el campo sustituye a la fila, con el nombre seleccionado. Intro guarda y Escape cancela. Hasta 40 caracteres; vacío no se guarda.
- **Desvincular:** pide confirmación en un diálogo, con el foco en "Cancelar".

| Situación | Texto | Captura |
|---|---|---|
| Bajo el título | "Un Dispositivo está activo si se usó en las últimas 24 horas. Actualizado hace 4 min." | `01` |
| Confirmar | "¿Desvincular PC del cuarto?" "Se cierra la sesión en esa computadora y deja de recibir Descargas. No se borra ningún archivo, y su historial se conserva." "Si vuelves a entrar desde ella, contará como un Dispositivo nuevo." | `03` |
| Solo este | "Solo tienes este Dispositivo" "Instala rice-anime en otra computadora y entra con la misma cuenta de Google. Aparecerá aquí." | `04` |
| Cargando | Skeleton con la forma de las filas | `05` |
| Sin conexión | "Sin conexión con la API: ves lo último que cargó, y no puedes renombrar ni desvincular." Botones desactivados | `06` |
| No se renombró | "No pudimos cambiar el nombre de Laptop" "La API no respondió. Inténtalo de nuevo." El campo sigue abierto con lo escrito | `19` |
| No se desvinculó | "No pudimos desvincular PC del cuarto" "La API no respondió. Inténtalo de nuevo." | `20` |

## Detalle de Anime

Capturas: `07` a `12`.

- **La casilla sigue hablando de esta PC**, como en F3. Debajo del número va una marca por cada otro Dispositivo vinculado, en el orden de la pantalla Dispositivos: rellena si allí hay una Descarga exitosa, tenue si no. Al haber más Dispositivos, las marcas se estrechan.
- **La leyenda** dice qué marca es de cada Dispositivo. Los lectores de pantalla lo oyen en la casilla: "también en Laptop".
- **Al elegir un Episodio** sale primero qué pasa en esta PC, como en F3, y debajo una línea por cada otro Dispositivo con su estado y cuándo: "Laptop: Descargado, hoy, 18:20", "PC del cuarto: Descarga fallida, 14 dic 2026, 22:01", "No lo tiene".
- **"Descargar también aquí"** sale en "Episodio 11. No está en esta PC".
- **Los que faltan:** "A esta PC le faltan 2 Episodios" "Del 11 al 12, desde tu Episodio de inicio." Cuenta los no especiales sin Descarga exitosa aquí que no estén ya en cola, también los fallidos y los cancelados. Si no falta ninguno, o no se sigue el Anime, no sale.
- **Con un solo Dispositivo** no hay marcas ni líneas (`11`).
- **Esta PC no descarga sola:** "Esta PC no descarga sola. Puedes pedirle Episodios a mano." sustituye al aviso de F3 (`08`). Con algo pedido a mano, el pie y Descargas muestran la cola como si estuviera activado.
- **Sin Carpeta raíz:** cualquiera de los dos botones abre antes el selector del sistema (`09`). Con una carpeta válida, la solicitud sigue sola; si se cancela, no se pide nada; si se rechaza, se abre Ajustes con el motivo, como en F3.
- **Sin conexión:** los botones se desactivan (`12`).

## Ajustes

| Situación | Texto | Captura |
|---|---|---|
| Iniciar con el sistema | "rice-anime arranca sola al encender la computadora, sin abrir la ventana. La encuentras en la bandeja del sistema." En macOS, "en la barra de menús" | `13` |
| Linux sin bandeja, una sola vez | "Tu escritorio no muestra iconos de bandeja" "Al cerrar la ventana, la app se minimiza y sigue descargando. En GNOME puedes instalar la extensión AppIndicator para tener el icono." + "Entendido" | `14` |
| Iniciar con el sistema, sin bandeja | "rice-anime arranca con la ventana minimizada al encender la computadora." | `14` |
| No se pudo cambiar | "No pudimos cambiar el inicio con el sistema" "Windows no aceptó el cambio. Inténtalo de nuevo." Con el nombre de cada sistema | `21` |

## Bandeja

Capturas: `15` y `16`.

- **Menú:** una línea con lo que hace la app, "Abrir rice-anime", "Actualizar" y "Salir".
- **Pulsar el icono** abre la ventana en Windows y Linux. En macOS abre el menú, como es habitual.
- **Primer cierre:** notificación "rice-anime sigue abierta" "Revisa y descarga desde la bandeja del sistema. Para cerrarla del todo, usa Salir en su icono." Solo una vez. En macOS, "desde la barra de menús".

| Estado del icono | Aspecto | Texto al pasar el ratón |
|---|---|---|
| Normal | El logo | "rice-anime" |
| Con Descargas en curso | Un círculo de acento abajo a la derecha | "Bajando Faro de Sal, Episodio 11" |
| Hace falta la verificación (gana a la anterior) | Un cuadrado ámbar abajo a la derecha | "jkanime pide una verificación" |

La forma cambia con el color, para que se distingan sin él.

## Esta PC se desvinculó

Captura: `17`. La app vuelve al login, el diseño de F1, con un aviso encima del botón: "Desvinculaste esta computadora" "Lo hiciste desde otro de tus Dispositivos. Tus archivos siguen aquí. Si vuelves a entrar, contará como un Dispositivo nuevo y no bajará lo anterior."
