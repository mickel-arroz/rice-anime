# Una base de F5

Para comprobar que la migración a Fichas (`0014`) no pierde nada.

- `base-f5.sql`: los datos, escritos a mano, para una base con las migraciones `0000` a `0013`. No son de nadie.
- `respuestas-f5.json`: lo que respondía la API de F5 (commit `6d0e508`) con esos datos, por Dispositivo y por ruta, el 23 de diciembre de 2026 a las 10:00 UTC. Se grabó con aquel código y no se edita.

# Una base de F6

Para comprobar que la migración de F7 (`0019`) solo añade.

- `base-f6.sql`: los datos, escritos a mano, para una base con las migraciones `0000` a `0018`. No son de nadie.
- `respuestas-f6.json`: lo que respondía la API de F6 (commit `a97af03`, con el mismo código que `6bbada1`) con esos datos, por Dispositivo y por ruta, el 23 de diciembre de 2026 a las 10:00 UTC. Se grabó con aquel código, antes de tocar el esquema, y no se edita.

# Una base de la 1.2.0

Para comprobar que los grupos de Fichas de F10 (`0024`) conservan lo que había, y que la API responde lo mismo.

- `base-1.2.0.sql`: los datos, escritos a mano, para una base con las migraciones `0000` a `0023`. No son de nadie.
- `respuestas-1.2.0.json`: lo que respondía la API de la 1.2.0 (tag `v1.2.0`) con esos datos, por Dispositivo y por ruta, el 23 de diciembre de 2026 a las 10:00 UTC. Se grabó con aquel código y no se edita.
