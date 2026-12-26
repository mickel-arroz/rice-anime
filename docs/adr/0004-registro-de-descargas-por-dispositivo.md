# El registro de Descargas es por Usuario y Dispositivo, y una Descarga exitosa es definitiva

Cada Dispositivo descargador baja los Episodios que le faltan a él, así que el mismo Episodio puede descargarse en varias PCs. Una Descarga exitosa queda registrada y el Episodio no vuelve a bajarse automáticamente en ese Dispositivo, aunque el Usuario borre o mueva el archivo. La app nunca borra archivos: limpiar es tarea del Usuario. Para bajar de nuevo, el Usuario lo pide a mano.

Una Descarga exitosa vale para el Anime, venga del Sitio que venga: el mismo número es el mismo Episodio en todas las Fichas emparejadas ([ADR 0009](0009-una-ficha-por-sitio.md)). El registro guarda de qué Ficha salió cada una, para poder decir cuáles revisar si después se corrige con qué Ficha se empareja el Anime.

## Considered Options

- **Registro por Usuario**: descartado porque, con él, la descarga en una PC impediría descargar en otra.
- **Revisar si el archivo existe en disco**: descartado porque el Usuario borra o mueve los Episodios que ya vio, y la app los volvería a descargar.
