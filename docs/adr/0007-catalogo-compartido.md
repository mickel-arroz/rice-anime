# El Catálogo se comparte entre todos los Usuarios

Lo que se saca de los Sitios es público, así que se guarda una sola vez en la API y la Revisión de cualquier Usuario actualiza el Catálogo de todos. Así hay menos peticiones a los Sitios y menos Verificaciones anti-bots para cada persona. Los Seguimientos y las Descargas sí pertenecen a cada Usuario.

El Catálogo compartido es de Fichas, no de Animes: cada una es de un Sitio, con sus Episodios ([ADR 0009](0009-una-ficha-por-sitio.md)). La API no admite un Sitio que no conoce, ni una imagen que no sea de su Sitio, y arma ella la dirección de cada Episodio.

## Considered Options

- **Un Catálogo por Usuario**: descartado porque multiplica el scraping y las Verificaciones anti-bots sin ningún beneficio, ya que los datos son públicos.
