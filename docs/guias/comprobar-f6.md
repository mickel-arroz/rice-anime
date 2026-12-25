# Lo que falta comprobar en F6, y solo puedes hacer tú

jkanime pide una verificación que solo puede pasar una persona. Por eso todo lo de jkanime real está sin probar. Lo de AnimeAV1 ya se probó con la app terminada, y no pidió ninguna.

Son unos 30 minutos, más una espera de 15 en medio. Usa datos de prueba: no toca tu app ni tus Animes.

## Antes de empezar

1. Abre PowerShell en la carpeta del repo, con la rama `feat/f6-multisitio`, y pega esto:

   ```powershell
   node apps/desktop/scripts/probar-f6.mjs
   ```

   La primera vez puede tardar varios minutos, porque descarga los programas de video. Después abre la app, ya con la sesión iniciada. No cierres PowerShell mientras la usas.
2. Pulsa **Activar**, elige la carpeta `Anime`, dentro de `prueba-f6`, en tu carpeta de usuario y enciende **Esta PC descarga episodios**.

Para salir: icono de rice-anime junto al reloj, clic derecho, **Salir**. El mismo comando la vuelve a abrir como estaba.

## Las comprobaciones

Apunta el número de lo que no salga como dice.

**1. Un Episodio que AnimeAV1 no puede dar.** Busca `digimon adventure`, abre **Digimon Adventure** y síguelo desde el **52**. Haz lo mismo con `yami shibai 16`, desde el **13**.
   - Los de Digimon quedan como "Te espera". AnimeAV1 solo los tiene doblados (se miró el 54; se supone que el 52 y el 53 también).
   - Yami Shibai baja mientras tanto, sin esperar a los otros.

**2. Pasar la verificación una sola vez.** Se abre una ventana de jkanime. Si no, pulsa **Ver Descargas** y **Pasar verificación**. Resuélvela.
   - La ventana se cierra sola y los tres de Digimon siguen, sin pulsar nada más.
   - Si la app pregunta qué Anime es en jkanime, elígelo: también es algo que hay que probar.
   - Al terminar, pulsa cada Episodio en **Ver Descargas**: dice que salió de jkanime y con qué Servidor.

**3. Que se vean.** Abre los videos desde la carpeta y salta al principio, a la mitad y al final. Los de Digimon deben estar en japonés con subtítulos. El de Yami Shibai usa el códec AV1: pruébalo también en la TV, si los ves ahí.

**4. Buscar y seguir en jkanime.** Busca `koupen`, pulsa **Buscar en jkanime**, abre **Koupen-chan** y síguelo desde el último.
   - Lleva la marca "Solo en jkanime", muestra sus Episodios y baja el último.

**5. Elegir la Ficha a mano.** Busca `cheat fuyo majutsushi`, pulsa **Buscar en jkanime**, abre el que empieza por "Tsuihou sareta Cheat Fuyo Majutsushi" y síguelo con **Solo nuevos**. Abajo, en **Fichas**, junto a AnimeAV1, pulsa **Elegir** y busca `chii fuyo`.
   - Aparece, y al guardarla el Anime pasa a usar AnimeAV1. Es el único de los 44 medidos que está en los dos Sitios y la app no une sola.

**6. Revisar ahora.** Cuando el botón se active, 15 minutos después de la última Revisión, púlsalo.
   - Dice "Revisando", después "Revisión terminada", y no falla con Koupen-chan, que solo está en jkanime.

**7. No la pide otra vez.** Sal de la app, ábrela con el mismo comando y busca algo en jkanime.
   - No vuelve a pedir la verificación, si no han pasado muchas horas.

**8. El aspecto.** El diseño de F6 lo eligió Claude y no lo has aprobado: "Te esperan", la barra de arriba con "Revisar ahora" y la sección Fichas. Di si cambiarías algo. Tampoco se probó con un lector de pantalla.

## Después, dile a Claude

- Qué números no salieron bien, y qué Servidor puso en cada Episodio de jkanime. Falta ver al menos uno que no sea Mp4upload (VOE, Streamwish, Desu o Magi), porque se bajan de otra forma.
- **"Ya pasé la verificación, mide lo que falta".** Hazlo el mismo día, porque caduca. Con tu sesión de prueba puede comprobar Animes antiguos, películas y versiones con el mismo título, que es donde sería más fácil unir dos Animes distintos.

Cuando acabe todo, borra la carpeta `prueba-f6` de tu carpeta de usuario.

## Más adelante, al publicar (después de F7)

1. Haz una copia de seguridad de la base en Turso antes de aplicar los cambios de F6. Solo se probaron con datos de prueba en esta PC.
2. Publica primero la API y enseguida la app: la app de F5 no entiende la API de F6.
3. Instala F6 encima de una copia instalada de F5. Se probó abriendo una versión después de la otra con los mismos datos, sin perder nada, pero no con el instalador.

## Una decisión tuya

Hay un fallo que viene de F1: si la app se cierra de golpe (un corte de luz, por ejemplo) segundos después de iniciar sesión por primera vez, hay que volver a iniciarla. No se pierde nada más. ¿Se arregla ahora o se deja anotado?
