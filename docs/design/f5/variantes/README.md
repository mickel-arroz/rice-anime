# PROTOTIPO DESECHABLE: actualizaciones (#27, #32)

**Pregunta:** ¿dónde avisa la app de que hay una versión nueva, y cómo se organiza la sección de Ajustes?

`variantes.html` se abre con doble clic, sin conexión. La barra amarilla no es parte del diseño: elige la variante (también con las flechas del teclado), el estado y el sitio. El tema se cambia en la cabecera. Los datos son inventados y los botones funcionan. También por URL: `#variante=A|B|C&e=<estado>&lugar=inicio|menu|ajustes&tema=claro|oscuro`; con `&limpio=1` se quita la barra.

| | Aviso fuera de Ajustes | Sección en Ajustes | Permiso con una Descarga en curso |
|---|---|---|---|
| **A, En la franja** | La franja bajo la cabecera, en lugar de "Próxima Revisión" | Tarjeta "Actualizaciones", la última | Diálogo |
| **B, En tu cuenta** | Una marca en el avatar; al abrir el menú, lo primero | Tarjeta "Versión de rice-anime", la primera, con la instalada y la nueva como casillas | Dentro de esa tarjeta: desde el menú se abre Ajustes |
| **C, En la columna** | Un aviso sobre "Estoy viendo", con "Más tarde" | En el pie del panel, junto a "Cerrar", siempre a la vista | En el mismo aviso o en el pie, donde se pulsó |

- **A** no añade piezas, pero la franja da un solo aviso a la vez: cede ante la conexión con la API, la verificación y los problemas de jkanime (estado 13). En Ajustes hay que bajar hasta la tarjeta; el prototipo baja solo.
- **B** es la que menos interrumpe, y la más fácil de no ver: sin abrir el menú solo hay una marca. Las casillas, que hasta ahora son Episodios, pasan a servir también para versiones.
- **C** es la más visible y nunca compite con jkanime, pero empuja la lista hacia abajo. El pie de Ajustes crece cuando hay algo que decir.

## Igual en las tres

- **Nunca reinicia sola.** "Reiniciar para actualizar" ya es el permiso; si hay una Descarga en curso, antes se explica que se detiene y se retoma al abrir, quizá desde cero, y hay que confirmar. El foco empieza en "Ahora no" y Escape cancela.
- **Fuera de Ajustes solo se avisa** de "lista", "versión nueva" y "reiniciando". Buscar, descargar, estar al día y los errores se ven solo en Ajustes.
- Se dice "buscar" y no "revisar", porque **Revisión** es otra cosa en el glosario.
- "Buscar actualizaciones" se desactiva mientras busca, descarga o reinicia, y en la app sin instalar.

| Estado | Texto |
|---|---|
| Al día | "Al día" "Se buscó hoy, 20:39. La app busca sola al abrirse y cada 24 horas." |
| Buscando | "Buscando actualizaciones" |
| Descargando | "Descargando la versión 1.4.0" "46 % de 112 MB. Puedes seguir usando la app." |
| Lista | "La versión 1.4.0 está lista" "Reinicia la app para usarla." + "Reiniciar para actualizar" |
| Con una Descarga en curso | "¿Reiniciar ahora?" "Está bajando Faro de Sal, Episodio 11, y va por el 46 %. Se detiene al cerrar la app y se retoma cuando vuelva a abrirse, aunque puede que empiece de cero." + "Ahora no", "Reiniciar ahora" |
| Reiniciando | "Reiniciando para actualizar" "La app se cierra y vuelve a abrirse sola en la versión 1.4.0." |
| Nueva, macOS | "Hay una versión nueva: 1.4.0" "En macOS se instala a mano: bájala de la página de descarga y reemplaza la app." + "Abrir página de descarga" |
| Nueva, `.deb` | Lo mismo, y "El paquete .deb se instala a mano: bájalo de la página de descarga y ábrelo." |
| Error de red | "No pudimos buscar actualizaciones", o "No pudimos descargar la versión 1.4.0" "Revisa tu conexión a internet. La app lo intenta otra vez al abrirse, o en 24 horas." |
| Nunca se buscó | "Todavía no se ha buscado" "La app busca sola al abrirse y cada 24 horas." |
| Sin instalar | "Esta copia no se actualiza" "Corre desde el código fuente. Solo la app instalada busca actualizaciones." |

**Notificación del sistema (propuesta, no está en el spec):** una por versión, y solo con la ventana cerrada o detrás de otra. Al pulsarla se abre la app; no reinicia.

- "rice-anime 1.4.0 está lista" "Reinicia la app cuando quieras. Las Descargas se retoman después."
- "Hay una versión nueva: rice-anime 1.4.0" "Bájala de la página de descarga."

## Cómo se genera

`node build.mjs`, sobre el prototipo aprobado de F4 (`docs/design/f4/prototipo.html`), con `f5.css` y `f5.js`.

**Veredicto (2026-12-24):** A, con la notificación del sistema. El diseño final está en `docs/design/f5/` de la rama `feat/f5-distribucion`.
