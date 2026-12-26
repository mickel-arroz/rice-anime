import { createCaida, type Petalo } from "./caida.ts";
import { type Area, clearance, findTextos } from "./textos.ts";

/** Un pétalo de un píxel de largo: estrecho en la base, ancho arriba y con su muesca en la punta. */
const outline =
  "M-.05 .5C-.17 .36-.38 .1-.36-.17C-.34-.4-.2-.5-.09-.5L.01-.39L.1-.49C.24-.47 .36-.34 .36-.13C.36 .12 .15 .38 .05 .5Q0 .53-.05 .5Z";

/** Van despacio: con más imágenes por segundo no se ven mejor, y gastan en proporción. */
const framesPerSecond = 30;
/** Se despierta un poco antes de la imagen que le toca, sea cual sea la frecuencia de la pantalla. */
const frameWait = 1000 / framesPerSecond - 4;

/** Cada cuánto se vuelve a mirar dónde hay textos. Al desplazar la página no hace falta: van con ella. */
const textosEveryMs = 250;

/** El canto de un pétalo también se ve. */
const minWidth = 0.25;

/** Lo que se ve de un pétalo volcado: 1 de frente; negativo, por el revés. */
function facing({ tilt }: Petalo) {
  const cosine = Math.cos(tilt);
  return Math.sign(cosine || 1) * (minWidth + (1 - minWidth) * Math.abs(cosine));
}

/**
 * Pétalos que caen en ese lienzo, del tamaño de la ventana, y se atenúan detrás de los textos de `content`.
 * Solo se mueven mientras se ve la ventana, que lo dice `setShown`: si no, no queda nada en marcha, y al volver
 * siguen donde estaban.
 */
export function createAnimacion(canvas: HTMLCanvasElement, content: Element) {
  const context = canvas.getContext("2d") as CanvasRenderingContext2D;
  const shape = new Path2D(outline);

  const caida = createCaida();
  let colors = readColors();
  let textos: Area[] = [];
  let textosAt = 0;
  /** Píxeles de la pantalla por cada uno de CSS. */
  let scale = 1;
  let isShown = false;
  let previous: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;

  function readColors() {
    const style = getComputedStyle(canvas);
    const fill = context.createLinearGradient(0, 0.5, 0, -0.5);
    fill.addColorStop(0, style.getPropertyValue("--petalo-base"));
    fill.addColorStop(1, style.getPropertyValue("--petalo-punta"));
    return { fill, behindText: style.getPropertyValue("--petalo-tras-texto") };
  }

  function drawPetalo(petalo: Petalo) {
    const { x, y, length, depth, turn, axis } = petalo;
    context.setTransform(scale, 0, 0, scale, x * scale, y * scale);
    context.rotate(turn);
    context.scale(length, length * facing(petalo));
    context.rotate(axis);
    // Siempre opaco por debajo: dos pétalos que se cruzan tras un texto no suman su color.
    context.globalAlpha = 1;
    context.fillStyle = colors.behindText;
    context.fill(shape);
    context.globalAlpha = (0.2 + 0.6 * depth) * clearance(textos, x + scrollX, y + scrollY);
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
    timer = setTimeout(requestNext, frameWait);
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
    /** Cambió el tema: los mismos pétalos, donde estaban, con los colores del nuevo. */
    recolor() {
      colors = readColors();
      draw();
    },
    stop() {
      pause();
      resized.disconnect();
      document.removeEventListener("visibilitychange", followVisibility);
    },
  };
}
