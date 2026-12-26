# PR apilados: F1 a F7

Cada spec sale de la rama del anterior y abre su PR contra esa rama. F1 es la base de la pila.

| Spec | Rama | Sale de | Base del PR |
|---|---|---|---|
| F1 (#1) | `feat/f1-base-y-cuentas` | `main` | `main` (#34) |
| F2 (#8) | `feat/f2-catalogo-y-seguimiento` | F1 | `feat/f1-base-y-cuentas` |
| F3 (#14) | `feat/f3-descargas` | F2 | `feat/f2-catalogo-y-seguimiento` |
| F4 (#21) | `feat/f4-dispositivos-y-segundo-plano` | F3 | `feat/f3-descargas` |
| F5 (#27) | `feat/f5-distribucion` | F4 | `feat/f4-dispositivos-y-segundo-plano` |
| F6 (#37) | `feat/f6-multisitio` | F5 | `feat/f5-distribucion` |
| F7 (#57) | `feat/f7-animes-nuevos` | F6 | `feat/f6-multisitio` |
| README y 1.0.0 | `docs/portada-y-1-0-0` | F7 | `feat/f7-animes-nuevos` (#72) |

## Reglas

- **No se fusiona nada hasta que los siete specs estén implementados.** Tampoco se empuja el primer tag, así que no hay versión pública antes. `main` no tiene el código de F1 mientras tanto: no crees ramas de spec desde `main`.
- **Cierre de issues:** cierra cada ticket en cuanto su código esté en GitHub, en la rama de su spec, sin esperar a `main`. Cierra el spec cuando termine su implementación, con la validación final hecha. Antes de cerrar, marca los criterios verificados y comenta el commit o PR y lo que falte comprobar.
- **Cerrado no significa en `main`:** el código de un issue cerrado puede estar solo en la rama de su spec.
- **Una rama por spec.** Los tickets se integran en la rama de su spec; no abren capas propias en la pila.
- **Revisión:** el diff de cada spec se mide contra la rama de abajo, no contra `main`.
- **Correcciones:** un fallo de un spec anterior se arregla en su rama y se propaga hacia arriba.
- **Ciérralos a mano** con `gh issue close`: GitHub solo aplica `Closes #n` cuando el PR se fusiona en `main`.
- **Fusión:** al final, en orden de F1 a F7, y después el README. Antes de fusionar cada PR, comprueba que su base ya es `main`.
- Usa la skill `gh-stack` para crear, sincronizar y fusionar la pila.
