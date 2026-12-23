# El Catálogo se comparte entre todos los Usuarios

Los Animes y Episodios sacados de jkanime son públicos, así que se guardan una sola vez en la API y la Revisión de cualquier Usuario actualiza el Catálogo de todos. Así hay menos peticiones a jkanime y menos Verificaciones anti-bots para cada persona. Los Seguimientos y las Descargas sí pertenecen a cada Usuario.

## Considered Options

- **Un Catálogo por Usuario**: descartado porque multiplica el scraping y las Verificaciones anti-bots sin ningún beneficio, ya que los datos son públicos.
