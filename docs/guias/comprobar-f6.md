# Lo que falta comprobar en F6, y solo puedes hacer tú

jkanime pide una verificación que solo puede pasar una persona. Por eso todo lo de jkanime real está sin probar. Lo de AnimeAV1 ya se probó con la app terminada, y no pidió ninguna.

Son unos 30 minutos, más una espera de 15 en medio. Usa datos de prueba: no toca tu app ni tus Animes.

## Antes de empezar

1. Abre PowerShell en la carpeta del repo, con la rama `feat/f6-multisitio`, y pega esto:

   ```powershell
   node apps/desktop/scripts/probar-f6.mjs
   ```

   La primera vez puede tardar varios minutos, porque descarga los programas de video. Después abre la app, ya con la sesión iniciada. No cierres PowerShell mientras la usas.
2. Pulsa **Activar** y **Elegir carpeta**, elige la carpeta `Anime`, dentro de `prueba-f6`, en tu carpeta de usuario y enciende **Esta PC descarga episodios**.

Para salir: icono de rice-anime junto al reloj, clic derecho, **Salir**. El mismo comando la vuelve a abrir como estaba.

## Las comprobaciones

Apunta el número de lo que no salga como dice. Solo bajan dos videos.

**1. Un Episodio que AnimeAV1 no puede dar.** Busca `digimon adventure`, abre **Digimon Adventure** y síguelo desde el **54**, que en AnimeAV1 solo está doblado.
   - Queda como "Te espera", y sale el aviso de que jkanime pide una verificación.

**2. Pasar la verificación.** Pulsa **Ver Descargas** y **Pasar verificación**, y resuélvela.
   - La ventana se cierra sola y el 54 sigue, sin pulsar nada más.
   - Al terminar, en **Ver Descargas** dice que salió de jkanime y con qué Servidor.
   - Pulsa **jkanime** en "Ver en AnimeAV1 o en jkanime": se abre la página de ese Episodio.

**3. Que se vea.** Abre el video desde la carpeta y salta al principio, a la mitad y al final. Debe estar en japonés con subtítulos.

**4. Buscar y seguir en jkanime.** Busca `umayuru`, pulsa **Buscar en jkanime**, abre **Umayuru: Full Gate!** y síguelo desde el último.
   - Lleva la marca "Solo en jkanime", muestra sus Episodios y baja el último.

**5. Elegir la Ficha a mano.** Busca `cheat fuyo majutsushi`, pulsa **Buscar en jkanime**, abre el que empieza por "Tsuihou sareta Cheat Fuyo Majutsushi" y síguelo con **Solo los nuevos** (**desde F8** se llama así y sale al pulsar "Estoy viendo", ver [`docs/design/f8/`](../design/f8/README.md)). Abajo, en **Fichas**, junto a AnimeAV1, pulsa **Elegir** y busca `chii fuyo`.
   - Aparece, y al guardarla el Anime pasa a usar AnimeAV1. El nombre de cada Sitio abre ahí la página del Anime.

**6. Revisar ahora.** Cuando el botón se active, 15 minutos después de la última Revisión, púlsalo.
   - Dice "Revisando", después "Revisión terminada", y no falla con Umayuru, que solo está en jkanime. Si sale un Episodio nuevo, espera 30 minutos en la cola antes de bajar.

**7. No la pide otra vez.** Pasa la verificación y, antes de 20 minutos, sal de la app, ábrela con el mismo comando y busca algo en jkanime.
   - No vuelve a pedirla. Pasada una media hora sí la pide, aunque no cierres la app: la caduca jkanime.

**8. El aspecto.** El diseño de F6 lo eligió Claude y no lo has aprobado: "Te esperan", la barra de arriba con "Revisar ahora" y la sección Fichas. Di si cambiarías algo. Tampoco se probó con un lector de pantalla.

## Después, dile a Claude

- Qué números no salieron bien, y qué Servidor puso en cada Episodio de jkanime. Lo que cuenta la app queda en `registro.txt`, dentro de `prueba-f6`: Claude puede leerlo.
- **"Ya pasé la verificación, mide lo que falta".** Dilo justo después de pasarla, porque caduca en una media hora. Con tu sesión de prueba puede comprobar Animes antiguos, películas y versiones con el mismo título, que es donde sería más fácil unir dos Animes distintos.

Cuando acabe todo, borra la carpeta `prueba-f6` de tu carpeta de usuario.

## Más adelante, al publicar (después de F7)

1. Publica primero la API y enseguida la app: la app de F5 no entiende la API de F6. La base de Turso nace vacía, así que no hay nada que copiar antes.
2. Instala F6 encima de una copia instalada de F5. Se probó abriendo una versión después de la otra con los mismos datos, sin perder nada, pero no con el instalador.

## Una decisión tuya

Hay un fallo que viene de F1: si la app se cierra de golpe (un corte de luz, por ejemplo) segundos después de iniciar sesión por primera vez, hay que volver a iniciarla. No se pierde nada más. ¿Se arregla ahora o se deja anotado?
