import { type AjusteDePetalos, petalosOriginales } from "../../../shared/petalos.ts";
import { createCaida, type Petalo } from "./caida.ts";
import { degradado, readColor, trasTexto } from "./colores.ts";
import { type Area, clearance, findTextos } from "./textos.ts";

/** Un pétalo de un píxel de largo: estrecho en la base, ancho arriba y con su muesca en la punta. */
const outline =
  "M-.05 .5C-.17 .36-.38 .1-.36-.17C-.34-.4-.2-.5-.09-.5L.01-.39L.1-.49C.24-.47 .36-.34 .36-.13C.36 .12 .15 .38 .05 .5Q0 .53-.05 .5Z";

/** Van despacio: con más imágenes por segundo no se ven mejor, y gastan en proporción. */
const frameMs = 1000 / 30;

/** Cada cuánto se vuelve a mirar dónde hay textos. Al desplazar la página no hace falta: van con ella. */
const textosEveryMs = 250;

/** El canto de un pétalo también se ve. */
const minWidth = 0.25;

/** Lo que se ve de un pétalo volcado: 1 de frente; negativo, por el revés. */
function facing({ tilt }: Petalo) {
  const cosine = Math.cos(tilt);
  return Math.sign(cosine || 1) * (minWidth + (1 - minWidth) * Math.abs(cosine));
}

/** Lo opaco que es uno según lo cerca que está. Con la transparencia original, entre 0,2 y 0,8. */
export function opacityOf({ depth }: Pick<Petalo, "depth">, transparency: number) {
  const original = 0.2 + 0.6 * depth;
  const strength = 2 * (1 - transparency / 100);
  return strength <= 1 ? original * strength : original + (1 - original) * (strength - 1);
}

/**
 * Pétalos que caen en ese lienzo y se atenúan detrás de los textos de `content`, si lo ocupa todo él. Con
 * `null`, no hay ninguno delante.
 * Solo se mueven mientras se ve la ventana, tenga o no el foco. Lo dicen `setShown` y, si otra la tapa del todo,
 * la página, en los sistemas que avisan. Si no se ve, no queda nada en marcha, y al volver siguen donde estaban.
 */
export function createAnimacion(canvas: HTMLCanvasElement, content: Element | null) {
  const context = canvas.getContext("2d") as CanvasRenderingContext2D;
  const shape = new Path2D(outline);

  const caida = createCaida();
  let ajuste = petalosOriginales;
  let colors = readColors();
  let textos: Area[] = [];
  let textosAt = 0;
  /** Píxeles de la pantalla por cada uno de CSS. */
  let scale = 1;
  let isShown = false;
  let previous: number | null = null;
  /** Cuándo toca la siguiente imagen. */
  let nextAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;

  function readColors() {
    const style = getComputedStyle(canvas);
    const original = style.getPropertyValue("--petalo-tras-texto");
    const own = ajuste.color === null ? null : readColor(ajuste.color);
    const { base, punta } = own
      ? degradado(own)
      : {
          base: style.getPropertyValue("--petalo-base"),
          punta: style.getPropertyValue("--petalo-punta"),
        };
    const fill = context.createLinearGradient(0, 0.5, 0, -0.5);
    fill.addColorStop(0, base);
    fill.addColorStop(1, punta);
    const fondo = readColor(getComputedStyle(document.documentElement).backgroundColor);
    return {
      fill,
      behindText: own ? trasTexto(own, { fondo, original: readColor(original) }) : original,
    };
  }

  function drawPetalo(petalo: Petalo) {
    const { x, y, turn, axis } = petalo;
    const length = petalo.length * (ajuste.size / 100);
    context.setTransform(scale, 0, 0, scale, x * scale, y * scale);
    context.rotate(turn);
    context.scale(length, length * facing(petalo));
    context.rotate(axis);
    // Opaco por debajo, salvo que se quieran más transparentes: dos que se cruzan tras un texto no suman su color.
    context.globalAlpha = Math.min(1, 2 * (1 - ajuste.transparency / 100));
    context.fillStyle = colors.behindText;
    context.fill(shape);
    context.globalAlpha =
      opacityOf(petalo, ajuste.transparency) *
      clearance(textos, x + scrollX, y + scrollY, length / 2);
    context.fillStyle = colors.fill;
    context.fill(shape);
  }

  function draw() {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const petalo of caida.petalos) drawPetalo(petalo);
  }

  function lookForTextos() {
    textos = findTextos(content);
    textosAt = performance.now();
  }

  function advance(now: number) {
    if (now - textosAt >= textosEveryMs) lookForTextos();
    if (previous !== null) caida.advance((now - previous) / 1000);
    previous = now;
    draw();
    // Se cuenta desde cuando tocaba esta, y no desde que salió: así salen 30 por segundo, ni más ni menos.
    const drawnAt = performance.now();
    nextAt = Math.max(nextAt + frameMs, drawnAt);
    timer = setTimeout(requestNext, nextAt - drawnAt);
  }
  const requestNext = () => {
    frame = requestAnimationFrame(advance);
  };

  function pause() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    previous = null;
  }
  function followVisibility() {
    pause();
    if (isShown && document.visibilityState === "visible") requestNext();
  }

  const resized = new ResizeObserver(([entry]) => {
    const [box] = entry?.devicePixelContentBoxSize ?? [];
    if (!entry || !box) return;
    const { width, height } = entry.contentRect;
    canvas.width = box.inlineSize;
    canvas.height = box.blockSize;
    scale = box.inlineSize / width;
    caida.resize(width, height);
    lookForTextos();
    // Cambiar el tamaño del lienzo lo borra: se repinta antes de que se vea vacío.
    draw();
  });
  resized.observe(canvas, { box: "device-pixel-content-box" });
  document.addEventListener("visibilitychange", followVisibility);

  return {
    setShown(shown: boolean) {
      isShown = shown;
      followVisibility();
    },
    /** Cambió el tema o el ajuste: los mismos pétalos, donde estaban, con el aspecto nuevo. */
    configure(next: AjusteDePetalos) {
      ajuste = next;
      colors = readColors();
      caida.configure({
        amount: ajuste.count / 100,
        size: ajuste.size / 100,
        speed: ajuste.speed / 100,
      });
      draw();
    },
    stop() {
      pause();
      resized.disconnect();
      document.removeEventListener("visibilitychange", followVisibility);
    },
  };
}
