---
name: rice-anime
description: La libreta de temporada, con casillas de borde fino, letra de ancho fijo y un solo acento.
colors:
  background-light: "#ffffff"
  background-dark: "#141414"
  surface-light: "#f5f7fa"
  surface-dark: "#1e1e1e"
  panel-light: "#eef1f6"
  panel-dark: "#0d0d0d"
  line-light: "#cdd4e4"
  line-dark: "#3d3d3d"
  skeleton-light: "#e2e6f0"
  skeleton-dark: "#2e2e2e"
  ink-light: "#0f0f0f"
  ink-dark: "#ededed"
  ink-secondary-light: "#595959"
  ink-secondary-dark: "#a8a8a8"
  on-panel-light: "#595959"
  on-panel-dark: "#bdbdbd"
  control-light: "#8a8a8a"
  control-dark: "#757575"
  accent-light: "#2438d6"
  accent-dark: "#9aa8ff"
  on-accent-light: "#ffffff"
  on-accent-dark: "#141414"
  connected-light: "#1f8a57"
  connected-dark: "#6fd3a0"
  alert-light: "#8a5200"
  alert-dark: "#f2c063"
  casilla-downloaded-light: "#14703f"
  casilla-downloaded-dark: "#4fbf8a"
  casilla-on-the-way-light: "#2438d6"
  casilla-on-the-way-dark: "#9aa8ff"
  casilla-attention-light: "#8a5200"
  casilla-attention-dark: "#f2c063"
  casilla-off-light: "#5a5a5a"
  casilla-off-dark: "#a3a3a3"
  en-emision-light: "#0f7a45"
  en-emision-dark: "#45cf8f"
  finalizado-light: "#c41e36"
  finalizado-dark: "#ff6f7f"
  flor-petals-light: "#c26a84"
  flor-petals-dark: "#d9a3b1"
  petalo-base-light: "#d9839d"
  petalo-base-dark: "#a8667c"
  petalo-punta-light: "#f0a9be"
  petalo-punta-dark: "#e3a5b9"
  petalo-tras-texto-light: "#f4d2dc"
  petalo-tras-texto-dark: "#583141"
typography:
  display:
    fontFamily: "Geist Pixel, Geist Mono Variable, ui-monospace, monospace"
    fontSize: "48px"
    fontWeight: 400
    lineHeight: 1.05
  headline:
    fontFamily: "Geist Pixel, Geist Mono Variable, ui-monospace, monospace"
    fontSize: "32px"
    fontWeight: 400
    lineHeight: 1.15
  title-panel:
    fontFamily: "Geist Pixel, Geist Mono Variable, ui-monospace, monospace"
    fontSize: "24px"
    fontWeight: 400
    lineHeight: 1.25
  title-section:
    fontFamily: "Geist Pixel, Geist Mono Variable, ui-monospace, monospace"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  anime-name:
    fontFamily: "Geist Mono Variable, ui-monospace, monospace"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: 1.4
  body:
    fontFamily: "Geist Mono Variable, ui-monospace, monospace"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.6
  body-small:
    fontFamily: "Geist Mono Variable, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  casilla:
    fontFamily: "Geist Mono Variable, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1
  label:
    fontFamily: "Geist Mono Variable, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.5
rounded:
  tag: "4px"
  cell: "6px"
  control: "8px"
  card: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  page: "32px"
components:
  button-primary-light:
    backgroundColor: "{colors.accent-light}"
    textColor: "{colors.on-accent-light}"
    rounded: "{rounded.control}"
    padding: "0 20px"
    height: "52px"
  button-secondary-light:
    textColor: "{colors.ink-light}"
    rounded: "{rounded.control}"
    padding: "0 18px"
    height: "44px"
  button-outline-light:
    textColor: "{colors.accent-light}"
    rounded: "{rounded.control}"
    padding: "0 18px"
    height: "44px"
  card-anime-light:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.card}"
    padding: "16px"
  input-light:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  tag-airing-light:
    textColor: "{colors.en-emision-light}"
    rounded: "{rounded.tag}"
    padding: "2px 8px"
  tag-finished-light:
    textColor: "{colors.finalizado-light}"
    rounded: "{rounded.tag}"
    padding: "2px 8px"
  casilla-downloaded-light:
    textColor: "{colors.casilla-downloaded-light}"
    rounded: "{rounded.cell}"
    typography: "{typography.casilla}"
  button-primary-dark:
    backgroundColor: "{colors.accent-dark}"
    textColor: "{colors.on-accent-dark}"
    rounded: "{rounded.control}"
    padding: "0 20px"
    height: "52px"
  button-secondary-dark:
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.control}"
    padding: "0 18px"
    height: "44px"
  button-outline-dark:
    textColor: "{colors.accent-dark}"
    rounded: "{rounded.control}"
    padding: "0 18px"
    height: "44px"
  card-anime-dark:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.card}"
    padding: "16px"
  input-dark:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.ink-dark}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  tag-airing-dark:
    textColor: "{colors.en-emision-dark}"
    rounded: "{rounded.tag}"
    padding: "2px 8px"
  tag-finished-dark:
    textColor: "{colors.finalizado-dark}"
    rounded: "{rounded.tag}"
    padding: "2px 8px"
  casilla-downloaded-dark:
    textColor: "{colors.casilla-downloaded-dark}"
    rounded: "{rounded.cell}"
    typography: "{typography.casilla}"
---

# Design System: rice-anime

Describe lo que hay en el código. Los valores mandan desde [`tokens.css`](apps/desktop/src/renderer/src/styles/tokens.css) y los de [`components/ui`](apps/desktop/src/renderer/src/components/ui/). El porqué de cada pantalla está en [`docs/design/`](docs/design/), sobre todo en el de [F8](docs/design/f8/README.md). Los términos son los de [`GLOSSARY.md`](GLOSSARY.md).

## Overview

**Creative North Star: "La libreta de temporada"**

Una libreta en la que cada Episodio es una casilla que se va marcando. La interfaz es una cuadrícula tranquila: fondo liso, bordes finos, números alineados y una letra de ancho fijo. Se abre un momento, se ve cómo va todo y se cierra.

El color casi no se usa para decorar: dice algo. Un solo acento azul pide o señala, y las cinco familias de casillas y el Estado de un Anime tienen los suyos. El adorno es poco y siempre queda detrás: la flor de la marca y los pétalos que caen al fondo.

Los dos temas son iguales en todo menos en el color. El oscuro es gris neutro sobre un negro apagado; el claro es Niebla suave sobre blanco.

**Key Characteristics:**

- Casillas y etiquetas solo con borde, sin relleno.
- Un solo acento azul, el mismo en los dos temas con distinto brillo.
- Geist Mono en todo, y Geist Pixel solo en los títulos.
- Plano: la sombra es solo para lo que flota.
- Carátulas pequeñas: acompañan al texto, no lo sustituyen.

## Colors

Neutros casi sin color, un acento azul y pocos colores con significado. Cada token tiene dos valores, y `light-dark()` elige el del tema. Aquí arriba van con `-light` y `-dark`; en el código es un solo nombre, como `--accent`.

### Primary

- **Azul de acento** (`--accent`: `#2438d6` en claro, `#9aa8ff` en oscuro): la acción principal, los enlaces, lo elegido, el foco y lo que está en marcha.

### Con significado

| Token | Claro | Oscuro | Dice |
|---|---|---|---|
| `--casilla-downloaded` | `#14703f` | `#4fbf8a` | Descargado |
| `--casilla-on-the-way` | `#2438d6` | `#9aa8ff` | En camino |
| `--casilla-attention` | `#8a5200` | `#f2c063` | Necesita atención |
| `--casilla-off` | `#5a5a5a` | `#a3a3a3` | No se descarga, En pausa |
| `--en-emision` | `#0f7a45` | `#45cf8f` | En emisión |
| `--finalizado` | `#c41e36` | `#ff6f7f` | Finalizado |
| `--alert` | `#8a5200` | `#f2c063` | Un fallo o un problema |
| `--connected` | `#1f8a57` | `#6fd3a0` | Conectado, solo en su punto |

Qué estados entran en cada familia de casillas está en el [diseño de F8](docs/design/f8/README.md#familias-de-las-casillas).

### Neutral

- **Fondo** (`--background`: `#ffffff` en claro, `#141414` en oscuro): la página y los paneles laterales.
- **Niebla suave** (`--surface`: `#f5f7fa` en claro, `#1e1e1e` en oscuro): cards, campos, menús, diálogos y avisos.
- **Hueco** (`--panel`: `#eef1f6` en claro, `#0d0d0d` en oscuro): el fondo de las cajas de Episodios, de la Descarga en curso y de las pantallas de entrada.
- **Línea** (`--line`: `#cdd4e4` en claro, `#3d3d3d` en oscuro): bordes y separadores.
- **Borde de control** (`--control`: `#8a8a8a` en claro, `#757575` en oscuro): donde la línea no se distinguiría, como un interruptor.
- **Tinta** (`--ink`: `#0f0f0f` en claro, `#ededed` en oscuro) y **tinta secundaria** (`--ink-secondary`: `#595959` en claro, `#a8a8a8` en oscuro).
- **Carga** (`--skeleton`: `#e2e6f0` en claro, `#2e2e2e` en oscuro): lo que todavía no llega.

### Marca

La flor (`--flor-*`) y los pétalos (`--petalo-*`) son rosados. No se usan en controles, textos ni estados. Los pétalos se atenúan detrás de un texto, y en Ajustes se cambian de color o se quitan.

### Named Rules

**The Sin rellenos Rule.** Las casillas de Episodio y las etiquetas llevan el color en el borde, el texto y el icono, nunca en el fondo.

**The El rojo es de Finalizado Rule.** Un fallo o algo que pide atención va en ámbar (`--alert`). El rojo solo dice que un Anime terminó.

**The Nunca solo el color Rule.** Cada estado se distingue también por su icono, su borde o su texto.

## Typography

**Display Font:** Geist Pixel (los signos que no tiene salen en Geist Mono)
**Body Font:** Geist Mono (ui-monospace, monospace)

Geist Pixel da el carácter en los títulos, y Geist Mono hace que los números de los Episodios queden alineados.

### Hierarchy

- **Display** (48px, 1.05): el nombre de la app, al entrar.
- **Headline** (32px, 1.15): el título de una vista. En las pantallas de entrada, 28px.
- **Title de panel** (24px, 1.25): Ajustes y elegir una Ficha. El Detalle usa este tamaño en Geist Mono, porque es el nombre de un Anime.
- **Title de sección** (16px): secciones y ajustes. Los diálogos y los vacíos usan 20px, y los avisos de un Sitio, 18px. La Descarga en curso, también de 18px, va en Geist Mono.
- **Nombre de Anime** (Geist Mono, 700, 16px, 1.4): en una card. En el buscador, 14px y 600; en un carrusel, 13px y 500.
- **Body** (14px, 1.6): diálogos, campos y botones. Los avisos y el botón principal, 15px.
- **Body pequeño** (13px, 1.5): la franja, el pie y las explicaciones.
- **Label** (12px, 500): etiquetas y datos secundarios. La etiqueta pequeña, 11px: es lo mínimo.

### Named Rules

**The Geist Pixel desde 16 px Rule.** Un título de menos de 16 px, o que sea el nombre de un Anime, va en Geist Mono con la clase `plain-title`.

## Layout

- **Ventana:** se abre a 1100 × 720 y no tiene un tamaño mínimo.
- **Márgenes:** 32px a los lados de la página.
- **Inicio:** dos columnas, con la derecha de 240 a 320px de contenido. Con 700px o menos, una sola. Los demás cortes (560, 620, 680 y 860px) son de una pieza concreta.
- **Ritmo:** 8, 12 y 16px entre piezas; 20 y 24px dentro de una card o un panel.
- **Casillas:** cuadradas, de 50px, las que quepan por fila y 6px entre ellas. La cuadrícula de ocho es solo el dibujo de las pantallas de entrada.
- **Detalle y Ajustes:** un panel lateral de 680px, o el 40 % de la ventana si es ancho, y como mucho el 92 %.
- **Pie:** 68px, fijo abajo. El contenido deja 96px para que no tape nada.

## Elevation & Depth

Es plano. La profundidad la dan los tonos (hueco, fondo y Niebla suave) y una línea de 1px.

**Shadow Vocabulary**

- **Flotante** (`box-shadow: 0 16px 40px var(--shadow)`): menús y ventanas emergentes.
- **Velo** (`--veil`): lo que queda detrás de un panel o un diálogo.

### Named Rules

**The Solo flota lo que flota Rule.** Las cards, los paneles y los avisos no llevan sombra. Solo la llevan los menús y las ventanas emergentes.

## Shapes

- **Radios:** 4px en etiquetas, 6px en casillas, 8px en controles y avisos, 12px en cards, menús y diálogos.
- **Bordes:** 1px. Las casillas con color llevan 1,5px, y la que se elige, 2px.
- **Discontinuo:** algo que aún no es, o que se va a quitar: "Aún no sale", o una card descartada.
- **Carátulas:** 2:3 y con las esquinas redondeadas en las cards y el buscador. En un carrusel y en Últimos agregados se recortan a lo ancho.
- **Iconos:** de trazo, en 24 × 24, del color del texto. Los dibuja `Icon`, sin librerías.

## Components

Todos comparten el foco: un contorno de 2px con el acento, a 3px. Las casillas lo llevan con la tinta, a 2px.

### Buttons

Discretos: solo la acción principal va rellena. El radio es de 8px.

- **Primary:** acento relleno, 52px de alto, 15px y 500.
- **Secondary:** borde de línea, 44px. Es el de casi todo.
- **Outline:** borde y texto de acento, para lo que se sugiere. **Quiet:** sin borde, para salir.
- **Icon:** cuadrado de 44px. **Select:** enseña lo elegido y abre una lista. **Link:** dentro de un texto. **Inherit** y **plain** toman el aspecto de donde están.
- **"¿Visto?":** en el Detalle, borde y texto de acento, 34px de alto y 14px, aunque se pulsa en 44px. Marcado enseña un visto bueno, las estrellas y el número. Su tinte, al pasar el ratón y con la ventana abierta, es del 12 %.
- **Hover y active:** un tinte del 9 % y del 16 %, en 0,12 s. Si el botón va relleno, se mezcla con su relleno.
- **Disabled:** opacidad de 0,6. Conserva el foco (`aria-disabled`).

### Chips

`Tag`: borde de 1px, sin relleno, 12px y 500. Tonos: acento, En emisión, Finalizado, tranquilo, para lo que todos tienen, y ámbar, para un problema: "Sin sitio disponible", que va la primera. En el Detalle, el Tipo va en acento, para distinguirse de los géneros.

### Cards / Containers

- **Card de Anime:** Niebla suave, borde de 1px, 12px de radio y 16px de relleno. La carátula mide 100 × 150px y el texto la iguala en alto. Al pasar el ratón, el borde pasa al acento.
- **Card del buscador:** 154px de alto siempre, con una carátula de 88 × 132px y el título en las líneas que quepan.
- **Card del carrusel:** la carátula arriba, a todo el ancho, y el texto debajo. La lista "Vistos" usa la misma, con la portada del Detalle (177 × 252px), 7 por fila como mucho y las estrellas al final.
- **Descartada:** borde discontinuo y contenido difuminado. Solo funciona "Deshacer".

### Inputs / Fields

44px de alto, borde de línea y Niebla suave. Al editar un nombre, borde de acento sobre el fondo de la página. El interruptor son dos casillas: se llena la de la derecha.

### Navigation

- **Cabecera:** la flor, que lleva al Inicio, el buscador y el menú del perfil.
- **Franja de estado:** 44px como mínimo, bajo la cabecera. Normal, en marcha, problema (ámbar) y acción (fondo de acento, la única vez que se rellena).
- **Menú:** un solo contenedor con filas de 44px.
- **Pie de Descargas:** lo que baja ahora, siempre a la vista.

### Estrellas

Cinco, con su contorno siempre a la vista, que se llenan desde la izquierda de media en media.

- **Fijas:** 15px, del color del texto.
- **Para elegir:** 36px, cada una en 48px y sin huecos, con el acento. La mitad izquierda da la media. Al pasar el ratón enseñan la que quedaría, con opacidad de 0,65. Un clic guarda.

### Casilla de Episodio

La pieza propia de la app. Un cuadrado de 6px de radio, con el número en 13px y 600, y el icono debajo.

- **Bajando:** una línea de 4px en la base dice cuánto lleva.
- **Episodio de inicio:** una bandera con borde, en la esquina superior izquierda.
- **En otros Dispositivos:** marcas pequeñas abajo.
- **Hover, pulsada y foco:** el borde o el contorno pasan a la tinta.
- **Elegir sueltos:** pierde el color de su familia. La elegida lleva el borde del acento y se rellena solo su cuadrito.

### Apartado del Episodio

Lo que se abre bajo las casillas al pulsar una, en Descargas y en el Detalle. Una hoja con el fondo de la página y borde de línea: el icono de su familia en un cuadro de 44px, "Episodio N", el estado con su color y una frase; debajo, su carpeta y dónde verlo, cada uno con su icono. Las acciones van a la derecha, o debajo si la hoja mide 620px o menos. En Descargas, pulsar otra vez la casilla la cierra.

### Carga y movimiento

Lo que se carga enseña su hueco (`Skeleton`), con el tamaño de lo que va a llegar. La descripción de un Anime sale cuando se terminó de leer su Sitio, y hasta entonces va su hueco, con la forma de la guardada. El movimiento es corto: 0,12 s en los botones, 0,16 s en la flor, 0,22 s al entrar un panel y 0,25 s al difuminar una card. Lo que late (1,1 o 1,2 s) dice que algo está en marcha.

## Do's and Don'ts

### Do:

- **Do** usar los tokens de `tokens.css`. Un color nuevo se añade ahí, con sus dos temas.
- **Do** reutilizar `components/ui` antes de crear una pieza.
- **Do** dar 44 px de alto a lo que se pulsa y va suelto.
- **Do** comprobar cada texto en los dos temas: 4,5:1 como mínimo.
- **Do** guardar el sitio de lo que llega después, para que nada salte.
- **Do** quitar las animaciones con "reducir movimiento".

### Don't:

- **Don't** parecer un sitio de streaming: nada de carátulas a pantalla completa, fondos con la imagen del Anime ni filas interminables.
- **Don't** parecer un sitio pirata: nada de colores chillones, etiquetas llamativas, avisos que compiten ni botones que engañan.
- **Don't** parecer un panel de empresa: nada de tarjetas con cifras, gráficos o métricas que nadie pidió.
- **Don't** parecer un juego: nada de insignias, rachas, niveles ni celebraciones por ver Episodios.
- **Don't** rellenar casillas ni etiquetas.
- **Don't** usar el rojo para un fallo.
- **Don't** fingir la negrita de Geist Pixel: solo tiene un peso.
