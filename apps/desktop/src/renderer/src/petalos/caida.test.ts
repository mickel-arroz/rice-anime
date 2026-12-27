import { expect, test } from "vitest";
import { createCaida, margin } from "./caida.ts";

/** Siempre los mismos números, para que el test no dependa de la suerte. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

function open({ width = 1100, height = 720, seed = 7 } = {}) {
  const caida = createCaida(seeded(seed));
  caida.resize(width, height);
  /** Deja pasar ese tiempo, a 30 imágenes por segundo. */
  const wait = (seconds: number, onFrame = () => {}) => {
    for (let frame = 0; frame < seconds * 30; frame++) {
      caida.advance(1 / 30);
      onFrame();
    }
  };
  /** Cuántos hay en cada cuarto de la ventana. */
  const quarters = (width: number, height: number) => {
    const counts = [0, 0, 0, 0];
    for (const { x, y } of caida.petalos) {
      const quarter = (x < width / 2 ? 0 : 1) + (y < height / 2 ? 0 : 2);
      counts[quarter] = (counts[quarter] ?? 0) + 1;
    }
    return counts;
  };
  return { ...caida, wait, quarters };
}
const positions = ({ petalos }: Pick<ReturnType<typeof open>, "petalos">) =>
  petalos.map(({ x, y }) => ({ x, y }));

test("son pocos y pequeños, y ya están repartidos al empezar", () => {
  const caida = open();
  expect(caida.petalos).toHaveLength(28);
  expect(Math.max(...caida.petalos.map(({ length }) => length))).toBeLessThanOrEqual(14);
  expect(Math.min(...caida.quarters(1100, 720))).toBeGreaterThanOrEqual(4);
  // En una pantalla enorme tampoco son una nevada.
  expect(open({ width: 3840, height: 2160 }).petalos).toHaveLength(60);
});

test("tras una hora siguen los mismos, repartidos y dentro de la ventana", () => {
  const caida = open();
  const seen = [0, 0, 0, 0];
  let minutes = 0;
  caida.wait(3600, () => {
    minutes++;
    if (minutes % 300) return;
    caida.quarters(1100, 720).forEach((count, quarter) => {
      seen[quarter] = (seen[quarter] ?? 0) + count;
    });
  });
  expect(caida.petalos).toHaveLength(28);
  for (const { x, y } of caida.petalos) {
    expect(x).toBeGreaterThanOrEqual(-margin);
    expect(x).toBeLessThanOrEqual(1100 + margin);
    expect(y).toBeGreaterThanOrEqual(-margin);
    expect(y).toBeLessThanOrEqual(720 + margin);
  }
  const total = seen.reduce((sum, count) => sum + count, 0);
  for (const count of seen) expect(count / total).toBeGreaterThan(0.18);
});

test("caen, y las ráfagas los llevan de lado sin sacudirlos", () => {
  const caida = open();
  const speeds: { across: number; down: number }[] = [];
  let hardest = 0;
  let last = caida.petalos.map(({ velocityX }) => velocityX);
  caida.wait(120, () => {
    const count = caida.petalos.length;
    speeds.push({
      across: caida.petalos.reduce((sum, { velocityX }) => sum + velocityX, 0) / count,
      down: caida.petalos.reduce((sum, { velocityY }) => sum + velocityY, 0) / count,
    });
    const next = caida.petalos.map(({ velocityX }) => velocityX);
    hardest = Math.max(
      hardest,
      ...next.map((speed, index) => Math.abs(speed - (last[index] ?? 0))),
    );
    last = next;
  });
  const across = speeds.map((speed) => speed.across).sort((a, b) => a - b);
  const calm = across[Math.floor(across.length / 4)] ?? 0;
  expect(calm).toBeGreaterThan(0);
  expect(calm).toBeLessThan(25);
  expect(across.at(-1)).toBeGreaterThan(calm * 3);
  expect(speeds.reduce((sum, { down }) => sum + down, 0) / speeds.length).toBeGreaterThan(10);
  // En una imagen, ninguno cambia de golpe.
  expect(hardest).toBeLessThan(15);
});

test("cada vez es distinta", () => {
  const one = open({ seed: 7 });
  const other = open({ seed: 8 });
  expect(positions(one)).not.toEqual(positions(other));
});

test("al volver de una pausa siguen donde estaban, sin saltos", () => {
  const caida = open();
  caida.wait(5);
  const before = positions(caida);
  // La PC estuvo suspendida una hora.
  caida.advance(3600);
  positions(caida).forEach(({ x, y }, index) => {
    const was = before[index] ?? { x: 0, y: 0 };
    const isBack = Math.abs(x - was.x) > 1000 || Math.abs(y - was.y) > 600;
    if (!isBack) expect(Math.hypot(x - was.x, y - was.y)).toBeLessThan(margin);
  });
});

test("al pedir más, menos o más grandes, los que ya caían siguen donde estaban", () => {
  const caida = open();
  caida.wait(5);
  const before = positions(caida);
  caida.configure({ amount: 3, size: 2.5, speed: 1 });
  expect(caida.petalos).toHaveLength(85);
  expect(positions(caida).slice(0, 28)).toEqual(before);
  // Con el triple tampoco se ve entrar a ninguno: el borde crece con ellos.
  let furthest = 0;
  caida.wait(120, () => {
    furthest = Math.max(furthest, ...caida.petalos.map(({ x }) => x - 1100));
  });
  expect(furthest).toBeGreaterThan(margin);
  caida.configure({ amount: 1, size: 1, speed: 1 });
  expect(caida.petalos).toHaveLength(28);
});

test("más rápidos hacen el mismo recorrido en menos tiempo", () => {
  const [normal, rapida] = [open(), open()];
  rapida.configure({ amount: 1, size: 1, speed: 2 });
  for (let frame = 0; frame < 300; frame++) {
    normal.advance(1 / 30);
    rapida.advance(1 / 60);
  }
  expect(positions(rapida)).toEqual(positions(normal));
});

test("al cambiar el tamaño de la ventana, su número se ajusta y siguen repartidos", () => {
  const caida = open();
  caida.wait(5);
  caida.resize(1920, 1080);
  expect(caida.petalos).toHaveLength(60);
  expect(Math.min(...caida.quarters(1920, 1080))).toBeGreaterThanOrEqual(8);
  caida.resize(700, 600);
  expect(caida.petalos).toHaveLength(15);
  expect(Math.min(...caida.quarters(700, 600))).toBeGreaterThanOrEqual(1);
  caida.resize(0, 0);
  caida.resize(1100, 720);
  expect(Math.min(...caida.quarters(1100, 720))).toBeGreaterThanOrEqual(4);
});
