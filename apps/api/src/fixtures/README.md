# Una base de F5

Para comprobar que la migración a Fichas (`0014`) no pierde nada.

- `base-f5.sql`: los datos, escritos a mano, para una base con las migraciones `0000` a `0013`. No son de nadie.
- `respuestas-f5.json`: lo que respondía la API de F5 (commit `6d0e508`) con esos datos, por Dispositivo y por ruta, el 23 de diciembre de 2026 a las 10:00 UTC. Se grabó con aquel código y no se edita.

# Una base de F6

Para comprobar que la migración de F7 (`0019`) solo añade.

- `base-f6.sql`: los datos, escritos a mano, para una base con las migraciones `0000` a `0018`. No son de nadie.
- `respuestas-f6.json`: lo que respondía la API de F6 (commit `a97af03`, con el mismo código que `6bbada1`) con esos datos, por Dispositivo y por ruta, el 23 de diciembre de 2026 a las 10:00 UTC. Se grabó con aquel código, antes de tocar el esquema, y no se edita.

# La app 1.2.0

Para comprobar que la 1.2.0 sigue funcionando con la API de ahora (`version-1.2.0.test.ts`). No dice qué Sitios conoce, y rechaza una lista entera si trae uno que no conoce.

- `base-1.2.0.sql`: los datos, escritos a mano, que van encima de `base-f6.sql` en una base con las migraciones `0000` a `0023`. No son de nadie.
- `peticiones-1.2.0.json`: lo que pide la app y lo que respondía la API con esos datos, en orden, desde el 23 de diciembre de 2026 a las 10:00 UTC y con un segundo entre cada una. Se grabó con el código del tag `v1.2.0`: sus rutas, su `api-client.ts` y su API. No se edita. `contrato` es el nombre del que usa la app para leer esa respuesta.
- `packages/shared/src/fixtures/contratos-1.2.0.js`: esos contratos, juntos en un archivo con Rolldown desde el mismo tag. Tampoco se edita.
- `tercer-sitio-1.2.0.sql`: lo que añade otro Sitio, que la 1.2.0 no conoce, a esa base ya puesta al día. Con él se repiten las mismas peticiones, y la app tiene que recibir lo mismo (`version-1.2.0-tercer-sitio.test.ts`).

# Fichas emparejadas antes de los grupos

Para comprobar que los grupos de Fichas de F10 (migración `0024`) conservan lo que había, y que la API responde lo mismo.

- `base-parejas.sql`: los datos, escritos a mano, que van encima de `base-f6.sql` en una base con las migraciones `0000` a `0023`. No son de nadie.
- `respuestas-parejas.json`: lo que respondía la API de la 1.2.0 (tag `v1.2.0`) con esos datos, por Dispositivo y por ruta, el 23 de diciembre de 2026 a las 10:00 UTC. Se grabó con aquel código y no se edita.
