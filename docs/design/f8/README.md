# Diseño de F8: pantallas

Aprobado por el dueño el 2026-12-26. [`elegido.html`](elegido.html) lo enseña junto y funcionando: se abre con doble clic, sin conexión. La barra amarilla no es parte del diseño: cambia de apartado, de escenario y de tema. Los datos son inventados.

Es un prototipo desechable: vale lo que se ve y cómo responde, no su código. Donde este documento y el prototipo no coincidan, manda este documento.

## Lo elegido

| Apartado | Forma |
|---|---|
| Casillas de Episodio | Sin relleno: el color de la familia va en el borde, el número y el icono |
| Cards de Animes nuevos y Estoy viendo | Portada enmarcada, del título al final de las casillas. Etiquetas con borde y sin relleno, con la forma que ya tiene `Tag` |
| Buscador | En lista: portada 2:3 pequeña y el título entero al lado. Los filtros, en un botón con icono |
| Menú del perfil | Un solo contenedor en el que todo son filas: la persona, la PC con su carpeta, y las opciones |
| Modo claro | Página blanca, con Niebla suave en cards y paneles |

**Sin rellenos** vale para todas las etiquetas y casillas.

## Familias de las casillas

| Familia | Estados |
|---|---|
| Descargado | Descargado |
| En camino | Bajando, En cola, Aún no sale (con borde discontinuo) |
| En pausa | En pausa (gris, con el borde entero; añadida en F9, #125) |
| Necesita atención | Te espera, Descarga fallida, El archivo cambió |
| No se descarga | Sin descargar, Cancelada, No está en la carpeta, Especial |

El nombre exacto del estado se lee al pulsar la casilla. "No está en la carpeta" no va en ámbar porque borrar lo ya visto es lo normal ([ADR 0004](../../adr/0004-registro-de-descargas-por-dispositivo.md)).

- **Bajando:** lo que lleva es una línea en la base de la casilla.
- **Episodio de inicio:** una bandera solo con borde.
- **Al elegir Episodios sueltos:** la elegida lleva el borde del acento, y solo se rellena su cuadrito.

## Colores

| Para | Oscuro | Claro |
|---|---|---|
| Descargado | `#4fbf8a` | `#14703f` |
| En camino | `#9aa8ff` | `#2438d6` |
| Necesita atención | `#f2c063` | `#8a5200` |
| No se descarga: texto | `#a3a3a3` | `#5a5a5a` |
| En emisión | `#45cf8f` | `#0f7a45` |
| Finalizado | `#ff6f7f` | `#c41e36` |
| Solo en jkanime, Estoy viendo | `#9aa8ff` | `#2438d6` |

Los fondos del modo claro. El modo oscuro no cambia los suyos.

| Token | Claro |
|---|---|
| `--background` | `#ffffff` |
| `--surface` | `#f5f7fa` |
| `--panel` | `#eef1f6` |
| `--line` | `#cdd4e4` |
| `--skeleton` | `#e2e6f0` |

El menor contraste medido en textos y casillas es 5,0:1. No se midieron los iconos sueltos. El texto desactivado no tiene mínimo: al elegir Episodios sueltos, el de las casillas que no se pueden marcar queda entre 2,3:1 y 4,1:1.

## Comportamiento

- **Pulsar una casilla** enseña su detalle debajo de la cuadrícula. "Elegir sueltos" cambia de modo, y ahí se elige con clic, arrastrando o con Mayús + clic.
- **"No me interesa":** la card se queda en su sitio con todo difuminado y el borde discontinuo. En el lugar del botón sale un ojo abierto, "Deshacer". Sustituye al hueco de [F7](../f7/README.md); los 10 segundos siguen igual, y el prototipo no los simula. Mientras está difuminada, solo funciona el ojo.
- **Un filtro activo** se avisa con un punto en el botón.
- **El buscador** filtra lo que ya cargó, y no ordena.
- **Con menos movimiento** en el sistema, la card se difumina sin animación.
