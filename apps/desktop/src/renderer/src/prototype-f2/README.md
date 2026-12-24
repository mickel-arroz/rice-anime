# PROTOTIPO DESECHABLE: pantallas de F2 (#8)

**Pregunta:** ¿cómo se ven y se recorren Últimos agregados, Buscar, Detalle de Anime, Estoy viendo y el estado de la Revisión?

**Veredicto (2026-12-23):** la variante B, "Mesa única". El diseño que se implementa está en `docs/design/f2/` de la rama `feat/f2-catalogo-y-seguimiento`.

- Las tres variantes (A "Barra lateral", B "Mesa única", C "Lista y detalle") están en el commit `d9778bf`.
- Desde entonces, esta carpeta tiene solo la B, con todos los avisos.
- `pnpm prototype:f2` la sirve en http://localhost:5188/prototype-f2.html.

Para volver a exportarla, desde `apps/desktop`:

```sh
pnpm exec vite build --config prototype-f2.vite.config.ts
node prototype-f2.capture.ts out/prototype-f2/prototipo.html out/prototype-f2/capturas
```
