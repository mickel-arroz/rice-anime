# Comprobar F10 antes de fusionar

Son unos 45 minutos, casi todo mirar. La app de prueba lee AnimeAV1, AnimeFLV y jkanime de verdad, pero con una cuenta, una API y una base propias en tu PC: no toca producción, tu app instalada ni tus Animes. Todo queda en la carpeta `prueba-f10` del repo, que git no ve.

## Antes de empezar

1. En PowerShell, en la carpeta del repo:

   ```powershell
   git switch feat/f10-sitios
   ```

2. Abre la app de prueba. La primera vez tarda unos minutos, porque prepara los programas de video:

   ```powershell
   node apps/desktop/scripts/probar-f10.mjs
   ```

   La ventana sale en la pantalla de más a la izquierda, ya con la sesión iniciada. No cierres PowerShell mientras la usas.
3. Pulsa **Activar** y **Elegir carpeta**, elige `prueba-f10\Anime`, dentro del repo, y enciende **Esta PC descarga episodios**. No enciendas que se abra al iniciar Windows.

Para cerrarla: icono de rice-anime junto al reloj, clic derecho, **Salir**. Cada comando de abajo la vuelve a abrir como estaba. **Ciérrala siempre antes de lanzar el siguiente.**

Apunta el número de lo que no salga como dice.

## A. Con los tres Sitios

**1. Descargar.** En Inicio, en "Animes nuevos", abre un Anime de esta temporada, pulsa **Estoy viendo** y síguelo desde el último Episodio. Apunta su nombre: lo usas en la parte B.
   - Baja de AnimeAV1, en 1080p o en 720p, y no pide ninguna verificación.
   - Ábrelo desde la carpeta y salta a la mitad: se ve bien.

**2. El recorrido del buscador.** Busca otro Anime de temporada.
   - Bajo el título salen AnimeAV1, con cuántos resultados dio, y AnimeFLV y jkanime, "sin mirar".

**3. Buscar en otros sitios.** Pulsa ese botón.
   - Sigue en AnimeFLV, sin pedir nada. Abre uno de sus resultados: salen su descripción, sus géneros y todos sus Episodios. Su catálogo es corto: si no lo tiene, pasa solo al siguiente o lo dice.
   - Púlsalo otra vez: sigue en jkanime. Solo si jkanime la pide sale su aviso: pulsa **Pasar verificación** y resuélvela. La búsqueda sigue sola.
   - Al terminar, el botón desaparece.
   - Pulsa **AnimeAV1** en el recorrido: vuelven sus resultados al instante, sin buscar otra vez.

**4. Uno que solo está en jkanime.** Busca `umayuru`, pulsa **Buscar en otros sitios**, abre **Umayuru: Full Gate!** y síguelo con **Solo los nuevos**. Si ya está en AnimeAV1, vale cualquiera con la marca "Solo en jkanime".
   - Queda en "Estoy viendo", y su Detalle enseña sus Episodios.

## B. Con AnimeAV1 apagado

Cierra la app y ábrela así:

```powershell
node apps/desktop/scripts/probar-f10.mjs --sin animeav1
```

**5. Nada nombra AnimeAV1.** Mira Inicio, busca algo, y abre el Detalle del Anime del paso 1 y las Descargas.
   - El recorrido solo tiene AnimeFLV y jkanime.
   - Inicio se lee de AnimeFLV: sus "Últimos agregados" son los de su página.
   - Si jkanime pide la verificación, sale su aviso.

**6. Lo que sigues continúa.** Si la pide, pasa la verificación, y pulsa **Revisar ahora** cuando se active, a los 15 minutos de la última Revisión.
   - El Anime del paso 1 sigue en "Estoy viendo" y ahora se lee de AnimeFLV o, si no lo tiene, de jkanime.
   - Su Episodio sigue como Descargado, y no baja otra vez.
   - Descarga otro Episodio suyo: baja de AnimeFLV si lo tiene, sin verificación. Ábrelo y salta a la mitad: se ve bien.

## C. Con jkanime apagado

Cierra la app y ábrela así:

```powershell
node apps/desktop/scripts/probar-f10.mjs --sin jkanime
```

**7. "Sin sitio disponible".** Mira el Anime del paso 4. La etiqueta tarda un poco en salir, porque antes lo busca en AnimeAV1 y en AnimeFLV.
   - Sigue en "Estoy viendo", con la etiqueta en ámbar.
   - En su Detalle dice "No se puede descargar más por ahora.", por qué, y **Emparejar a mano**. No nombra jkanime.

## D. Todos otra vez

Cierra la app y ábrela como al principio, sin `--sin`.

**8. Todo vuelve.**
   - El Anime del paso 1 vuelve a AnimeAV1, y el del paso 4 pierde la etiqueta.
   - No se baja nada que ya estuviera, y en `prueba-f10\Anime` siguen las mismas carpetas.

**9. Lo que nadie ha aprobado.** Los textos de las Descargas de un Anime sin Sitio no estaban en el diseño: un aviso con cuántas esperan y "sin sitio" en el tablero. Se ven si le queda un Episodio por bajar al apagar su Sitio.

## Al terminar

Cierra la app y borra los videos y todo lo demás:

```powershell
node apps/desktop/scripts/probar-f10.mjs --borrar
```

Si algo falló, antes de borrar díselo a Claude con su número: lo que cuenta la app queda en `prueba-f10\registro.txt`.
