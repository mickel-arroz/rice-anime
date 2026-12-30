# Sitios por prioridad, y los de verificación al final en las Descargas

Los Sitios activos son una lista ordenada que entrega la API, y cada Anime usa el primero que lo tiene. Quitar uno de la lista lo apaga en toda la app, sin borrar nada de lo guardado de él. Así se puede dejar de usar un Sitio, o cambiar el orden, sin tocar el resto ni publicar otra versión. Añadir uno sí la necesita, porque leerlo es cosa de la app, y las versiones que no lo conocen no reciben nada de él.

Cada Sitio dice además si es libre o si pide la Verificación anti-bots. En las Descargas pesa más que el orden y que la calidad: se prueba 1080p y 720p en todos los libres antes de visitar uno con verificación, aunque ya esté pasada. Se prefiere un Episodio a 720p a interrumpir al Usuario, y que el resultado no dependa del momento. En lo demás manda la lista tal cual.

## Considered Options

- **AnimeAV1 principal y jkanime de respaldo, fijos**: es lo que hacía la app. Se dejó porque no admite un tercer Sitio ni quitar uno, y porque visitaba jkanime por un 1080p aunque hubiera un 720p libre.
- **Leer varios Sitios a la vez**: descartado porque multiplica las lecturas y necesita siempre la verificación.
- **Buscar de antemano en los demás Sitios lo que se sigue**: descartado para no hacer visitas que casi nunca sirven. A cambio, cuando cae uno hay que buscarlo todo entonces.
- **La lista dentro de la app**: descartado porque apagar un Sitio obligaría a publicar una versión.

## Consequences

Un Sitio libre que empieza a pedir la verificación cuenta como caído, y el Usuario no puede pasarla. Para usarlo así hay que cambiar lo que dice de él la lista.

Los Sitios que alguna vez se usaron no se quitan nunca del código: sin ellos no se entenderían los datos guardados. Las versiones anteriores a este cambio no conocen la lista, y siguen leyendo un Sitio apagado hasta que se actualizan.
