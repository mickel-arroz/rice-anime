# Diseños de F2: Catálogo y Seguimiento

Diseño aprobado por el dueño del proyecto el 2026-12-23, avisos incluidos, para el spec F2 (#8) y sus tickets (#9 a #13). Es la variante "Mesa única".

- **`prototipo.html`**: prototipo navegable. Se abre con doble clic, sin instalar nada. La barra amarilla cambia de escenario y no es parte del diseño.
- **`capturas/`**: cada estado como imagen, a 1100 × 720 (el tamaño inicial de la ventana).
- **`implementado/`**: los mismos estados en la app, con el mismo número. Falta el `14`, que es una notificación del sistema.

Es referencia visual: la app lo implementa en React con los componentes de F1, no se copia tal cual. Los Animes y las imágenes son inventados. El código del prototipo y las variantes descartadas están en la rama `prototype/f2-pantallas`.

Los tokens, los radios y las reglas de `docs/design/f1/README.md` siguen vigentes.

## Estructura

No hay secciones ni menú: todo está en una sola pantalla.

| Zona | Contenido |
|---|---|
| Cabecera | Buscador, conexión con la API, tema y menú de cuenta |
| Franja de estado | Estado de la Revisión y avisos generales |
| Columna principal | "Estoy viendo" o, tras buscar, los resultados |
| Columna derecha | Últimos agregados |
| Panel derecho | Detalle de Anime, encima de lo demás. Se cierra con "Cerrar", Escape o pulsando fuera |

- **Cuenta y Este Dispositivo:** las tarjetas del Inicio de F1 pasan al menú del avatar.
- **Buscar:** solo al enviar el formulario, nunca mientras se escribe, para visitar jkanime lo mínimo.
- **Episodio de inicio:** no hay diálogo. "Estoy viendo" convierte la cuadrícula del panel en selector, con el último Episodio no especial ya marcado. El Usuario pulsa otra casilla o "Solo nuevos", y confirma con "Seguir desde el N". Los especiales no se pueden elegir. **Desde F8** se elige antes entre "Desde un Episodio" y "Solo los nuevos", y cada opción dice qué bajará: ver [`docs/como-funciona.md`](../../como-funciona.md#seguimientos).
- **Animes largos:** la cuadrícula va por tramos de 100 Episodios y abre en el último.

## Avisos

Cada aviso sale en uno de estos tres sitios:

1. **Franja de estado:** lo que afecta a toda la app. Muestra uno a la vez, por prioridad: sin API, verificación, fallo de jkanime, Revisión en curso, próxima Revisión.
2. **En el contenido:** lo que falló al buscar o al abrir un detalle, en el lugar donde iría el resultado.
3. **Notificación del sistema:** en F2, solo la Verificación anti-bots, y solo si la app no está en primer plano.

| Situación | Franja | En búsqueda o detalle | Captura |
|---|---|---|---|
| Todo en orden | "Próxima Revisión en 1 h 50 min" | | `01` |
| Primer uso | "La primera Revisión empieza en unos minutos" | Vacío con la siguiente acción | `03` |
| Revisión en este Dispositivo | "Revisando jkanime", "2 de 5 Animes" | | `10` |
| Revisión en otro | "Otro Dispositivo está revisando jkanime", sin decir cuál | | `11` |
| Pide verificación | "jkanime pide una verificación" + "Pasar verificación" | Lo mismo; al resolverla, la operación sigue sola | `12`, `13` |
| Verificación con la app en segundo plano | Igual | Notificación "Hay que pasar la verificación de jkanime"; al pulsarla se abre la ventana | `14` |
| Verificación sin resolver | "La Revisión se canceló: faltó pasar la verificación" + "Pasar verificación" | Se vuelve a pedir | `15` |
| jkanime no responde | "jkanime no responde", nuevo intento en unos 15 min | "jkanime no respondió" + "Reintentar" | `16` |
| jkanime cambió su página | "jkanime cambió su página y la app no puede leerla" | "No pudimos leer la página de jkanime", **sin** "Reintentar" | `17` |
| Fallo de jkanime en un Anime ya guardado | | Se ven los Episodios guardados, con un aviso | `18` |
| Sin conexión con la API | "Se perdió la conexión con la API"; la cabecera dice "Sin conexión" | Se ve lo último cargado; seguir y dejar de ver se desactivan | `19`, `20` |
| Búsqueda sin resultados | | "jkanime no tiene ningún Anime con…" | `05` |

Reglas:

- **Tono:** la franja en color de acento pide algo al Usuario; en color de aviso, algo falló y la app se ocupa. Nunca depende solo del color: siempre hay texto.
- **Un fallo no borra datos:** "Estoy viendo" y Últimos agregados vienen de la API y siguen visibles aunque jkanime falle.
- **La franja habla de la Revisión:** "jkanime no responde" y "cambió su página" salen en ella solo si cancelaron una Revisión, y se quitan cuando otra sale bien. Si lo que falló fue una búsqueda o un detalle, se dice en el contenido. La verificación pendiente sale siempre.
- **"No responde" y "cambió su página" son distintos:** el primero se arregla esperando; el segundo, actualizando la app.
- **Accesibilidad:** la franja usa `role="status"` y los fallos en el contenido, `role="alert"`.
- **Los avisos de F1 se conservan:** por ejemplo, el del cifrado débil va sobre "Estoy viendo", con el componente `Notice`. No está en el prototipo.

## Tokens nuevos

| Token | Claro | Oscuro |
|---|---|---|
| Aviso (`--alert`) | `#8A5200` | `#F2C063` |

Estos no cambian con el tema, porque van sobre el panel de la cuadrícula, sobre una imagen o sobre todo lo demás:

| Token | Color | Uso |
|---|---|---|
| `--veil` | `rgb(5 8 30 / 55%)` | Velo sobre lo que queda detrás del panel de detalle |
| `--caption` | `#10132A` | Fondo del título sobre la imagen de un Anime, en los resultados |
| `--on-caption` | `#E8EAF6` | Texto de ese título |
| `--episodio-off` | `rgb(255 255 255 / 8%)` | Casilla apagada: anterior al inicio, o de un Anime sin seguir |
| `--episodio-options` | `#1B2150` | Opciones del desplegable de tramos, que no admiten transparencias |

## Foco

El contorno es el de F1, con dos excepciones para que se distinga de lo que rodea: el botón de la franja en color de acento usa el color de su texto, y la casilla que se elige, `#E8EAF6`.

## Casillas de la cuadrícula

| Casilla | Significado en F2 |
|---|---|
| `#9AA8FF` | Episodio de inicio |
| `#3A4690` | Se descargará |
| Borde discontinuo | Episodio especial |
| Borde punteado, al final de la fila | Próximo Episodio, aún no publicado |
| Apagada | Anterior al inicio, o Anime sin seguir |

**Desde F3**, estos significados cambian: valen los de [`docs/design/f3/`](../f3/README.md#casillas-de-la-cuadrícula).
