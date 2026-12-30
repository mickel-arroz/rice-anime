# Una Ficha por Sitio, emparejadas en un Anime

Lo que cada Sitio publica de un Anime es una Ficha, que se identifica por el Sitio y su slug en él: el mismo slug en dos Sitios son dos Fichas. Un Anime es el conjunto de sus Fichas emparejadas, con una por Sitio como máximo.

Los Sitios no comparten un identificador: AnimeAV1 publica el de MyAnimeList, pero en las páginas guardadas de jkanime no aparece. Por eso se emparejan por el slug o el título, y solo si además cuadra la numeración. Cada Usuario puede corregirlo para sí.

## Considered Options

- **Emparejar aunque haya dudas**: descartado porque se guardaría otro Episodio como Descarga exitosa, que no se repite sola.
- **Guardar solo los pares encontrados y seguir la cadena en cada consulta**: descartado porque es lo que más se lee de la API, y porque con las decisiones de un Usuario una cadena puede llegar a dos Fichas del mismo Sitio.
- **Una tabla de grupos**: descartado porque obligaría a convertir los datos, y la API anterior no la entendería mientras se despliega.

## Consequences

Los Seguimientos, las Descargas y las Solicitudes son de una Ficha. Emparejar solo añade qué Fichas van juntas, así que se puede corregir o deshacer sin tocar lo ya registrado. Las Fichas de antes de F6 son todas de jkanime, porque era el único Sitio.

El emparejamiento automático se guarda aparte, por pares de Fichas y para todos los Usuarios. Qué Fichas forman un Anime se calcula en cada consulta, en un solo lugar de la API: las correcciones de cada Usuario se añaden ahí.

Las Fichas de un Anime forman un grupo, y se guardan todos sus pares, no solo los que se encontraron: si A va con B y B con C, también queda A con C. Así leerlo es un solo paso con dos Sitios o con más, y una Ficha de un Sitio que no está activo no se ve, pero las otras dos siguen juntas. Lo que no se deba ver se quita al leer, con el grupo ya completo. El trabajo está en la escritura: al emparejar dos Fichas se unen sus dos grupos enteros, si caben. Si entre los dos hay dos Fichas del mismo Sitio, no se unen y queda como dudoso. La numeración se comprueba solo entre las dos que se emparejan: las demás ya cuadraron con ellas, y pueden llevar tiempo sin leerse.

Lo que un Usuario decide a mano se guarda igual, por pares, pero con su nombre: manda sobre lo automático, que no se toca, y los demás no lo ven. Corregir la Ficha de un Sitio no toca las de los otros. Si la que elige ya iba con más, vienen con ella si caben y, si no, la elegida deja a las suyas. Cuando algo se empareja solo, se une también a los Animes que cada Usuario armó a mano; si en alguno no cabe, a él le queda como dudoso y nada de lo suyo cambia. Al quitar una Ficha de un Anime, su Seguimiento pasa a otra de las que siguen, y sus Descargas conservan de qué Ficha salieron pero cuentan para el Anime que se queda: nada se vuelve a bajar sin pedirlo.

Entre los Animes nuevos no se espera a emparejar: dos Fichas con el mismo slug o título salen como un solo Anime, igual que tres en tres Sitios, aunque no se sepa si la numeración cuadra, porque de uno recién añadido a menudo falta leer una de las dos. Ahí equivocarse solo esconde o junta una card durante unos días; sus Descargas no cambian. Nada se guarda como emparejado, se decide en el mismo lugar de la API (`juntarIguales`), y lo que un Usuario separó a mano le sale separado.
