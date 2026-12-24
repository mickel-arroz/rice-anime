# PROTOTIPO DESECHABLE: pantallas de F2 (#8)

**Pregunta:** ¿cómo se ven y se recorren Últimos agregados, Buscar, Detalle de Anime, Estoy viendo y el estado de la Revisión?

Tres variantes en `/prototype-f2.html`, con `?variant=A|B|C`. `escenario` cambia el estado: `datos`, `revisando`, `verificacion`, `cargando`, `vacio`, `error`.

Se abre con `pnpm prototype:f2`, en http://localhost:5188/prototype-f2.html. Los datos son inventados, todo vive en memoria y nada toca jkanime ni la API.

| Variante           | Navegación                     | Detalle                        | Episodio de inicio        | Estado de la Revisión     |
| ------------------ | ------------------------------ | ------------------------------ | ------------------------- | ------------------------- |
| A, Barra lateral   | Una pantalla por sección       | Pantalla completa              | Diálogo                   | Pie de la barra           |
| B, Mesa única      | Todo a la vista, sin secciones | Panel que entra por la derecha | Se pulsa en la cuadrícula | Línea en la cabecera      |
| C, Lista y detalle | Pestañas sobre una lista       | Siempre abierto a la derecha   | Barra con contador        | Barra inferior de 4 horas |

**Veredicto:** pendiente.
