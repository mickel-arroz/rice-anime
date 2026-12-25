# Una Ficha por Sitio, emparejadas en un Anime

Lo que cada Sitio publica de un Anime es una Ficha, que se identifica por el Sitio y su slug en él: el mismo slug en dos Sitios son dos Fichas. Un Anime es el conjunto de sus Fichas emparejadas, con una por Sitio como máximo.

Los Sitios no comparten un identificador: AnimeAV1 publica el de MyAnimeList, pero en las páginas guardadas de jkanime no aparece. Por eso se emparejan por el slug o el título, y solo si además cuadra la numeración. Cada Usuario puede corregirlo para sí.

## Considered Options

- **Emparejar aunque haya dudas**: descartado porque se guardaría otro Episodio como Descarga exitosa, que no se repite sola.

## Consequences

Los Seguimientos, las Descargas y las Solicitudes son de una Ficha. Emparejar solo añade qué Fichas van juntas, así que se puede corregir o deshacer sin tocar lo ya registrado. Las Fichas de antes de F6 son todas de jkanime, porque era el único Sitio.

El emparejamiento automático se guarda aparte, por pares de Fichas y para todos los Usuarios. Qué Fichas forman un Anime se calcula en cada consulta, en un solo lugar de la API: las correcciones de cada Usuario se añaden ahí.

Lo que un Usuario decide a mano se guarda igual, por pares, pero con su nombre: manda sobre lo automático, que no se toca, y los demás no lo ven. Al quitar una Ficha de un Anime, su Seguimiento pasa a otra de las que siguen, y sus Descargas conservan de qué Ficha salieron pero cuentan para el Anime que se queda: nada se vuelve a bajar sin pedirlo.

Entre los Animes nuevos no se espera a emparejar: dos Fichas con el mismo slug o título salen como un solo Anime, aunque no se sepa si la numeración cuadra, porque de uno recién añadido a menudo falta leer una de las dos. Ahí equivocarse solo esconde o junta una card durante unos días; sus Descargas no cambian. Nada se guarda como emparejado, se decide en el mismo lugar de la API (`twinOf`), y lo que un Usuario separó a mano le sale separado.
