/** Un pétalo en el aire. Las distancias van en píxeles, los ángulos en radianes y el tiempo en segundos. */
export interface Petalo {
  x: number;
  y: number;
  /** De 0, el más lejano, a 1. El que está cerca es más grande, más nítido y va más rápido. */
  readonly depth: number;
  readonly length: number;
  /** Hacia dónde apunta. */
  turn: number;
  /** Cómo está volcado: se ve de frente en 0 y en π, y de canto a mitad de camino. */
  tilt: number;
  /** El eje sobre el que se vuelca. */
  readonly axis: number;
  readonly turnSpeed: number;
  readonly tiltSpeed: number;
  /** Lo que se mece de lado al volcarse. */
  readonly sway: number;
  readonly fallSpeed: number;
  velocityX: number;
  velocityY: number;
}

interface Gust {
  startedAt: number;
  speed: number;
}

/** Un pétalo por cada tantos píxeles de ventana, y como mucho estos. */
const areaPerPetalo = 28_000;
const maxPetalos = 60;

/** Lo que sobresale de la ventana, al tamaño original, antes de volver a entrar por el otro lado: nunca se le ve aparecer. */
export const margin = 16;

/** Tras una pausa, el siguiente paso no intenta recuperar el tiempo perdido. */
const maxStep = 0.1;

const gustFrontSpeed = 700;
const gustPeak = 0.9;
/** Después ya no se nota. */
const gustEnd = 12;

/** Repartidos sin huecos ni montones, sea cual sea su número: sucesiones de baja discrepancia. */
const spread = (index: number, step: number, from: number) => (from + index * step) % 1;

/**
 * Pétalos de cerezo que se lleva el viento. Sopla siempre un poco y, cada tanto, llega una ráfaga por la
 * izquierda que los va alcanzando. No conoce la pantalla: solo dice dónde está cada uno.
 */
export function createCaida(random: () => number = Math.random) {
  const between = (min: number, max: number) => min + random() * (max - min);
  const petalos: Petalo[] = [];
  const seeds = { x: random(), y: random(), depth: random() };
  let width = 0;
  let height = 0;
  /** Cuántas veces los originales. */
  let amount = 1;
  let speed = 1;
  let edge = margin;
  let time = 0;
  let gusts: Gust[] = [];
  let nextGustAt = between(2, 6);

  function adjustCount() {
    const originales = Math.min(maxPetalos, (width * height) / areaPerPetalo);
    const count = Math.round(originales * amount);
    while (petalos.length < count) petalos.push(createPetalo(petalos.length));
    petalos.length = count;
  }

  function createPetalo(index: number): Petalo {
    const depth = spread(index, 0.618, seeds.depth);
    return {
      x: spread(index, 0.7549, seeds.x) * width,
      y: spread(index, 0.5698, seeds.y) * height,
      depth,
      length: 6 + 8 * depth,
      turn: between(0, 2 * Math.PI),
      tilt: between(0, 2 * Math.PI),
      axis: between(0, 2 * Math.PI),
      turnSpeed: between(0.15, 0.7) * (random() < 0.5 ? -1 : 1),
      tiltSpeed: between(1, 2.1),
      sway: between(8, 22),
      fallSpeed: between(20, 34),
      velocityX: 12,
      velocityY: 20,
    };
  }

  /** La fuerza de las ráfagas en esa columna, en píxeles por segundo. Sube deprisa y se apaga despacio. */
  function gustAt(x: number) {
    let speed = 0;
    for (const gust of gusts) {
      const age = (time - gust.startedAt - x / gustFrontSpeed) / gustPeak;
      if (age > 0) speed += gust.speed * age * Math.exp(1 - age);
    }
    return speed;
  }

  function blow() {
    if (time >= nextGustAt) {
      gusts.push({ startedAt: time, speed: between(50, 120) });
      nextGustAt = time + between(8, 20);
    }
    gusts = gusts.filter(({ startedAt }) => time - startedAt < gustEnd);
  }

  function move(petalo: Petalo, seconds: number) {
    const gust = gustAt(petalo.x);
    const nearness = 0.55 + 0.45 * petalo.depth;
    const breeze = 12 + 7 * Math.sin(time * 0.21 + petalo.y * 0.004);
    // De frente planea; de canto, cae.
    const flatness = Math.abs(Math.cos(petalo.tilt));
    const eddy = Math.sin(petalo.x * 0.006 + petalo.axis + time * 0.8);
    const targetX = nearness * (breeze + gust) + petalo.sway * Math.cos(petalo.tilt);
    const targetY = nearness * (petalo.fallSpeed * (1.35 - 0.7 * flatness) + 0.35 * gust * eddy);
    // Pesan poco, pero el viento no los para ni los arranca de golpe.
    const response = 1 - Math.exp(-3 * seconds);
    petalo.velocityX += (targetX - petalo.velocityX) * response;
    petalo.velocityY += (targetY - petalo.velocityY) * response;
    petalo.x += petalo.velocityX * seconds;
    petalo.y += petalo.velocityY * seconds;
    petalo.tilt += (petalo.tiltSpeed + gust * 0.025) * seconds;
    petalo.turn += petalo.turnSpeed * (1 + gust * 0.015) * seconds;
  }

  /** El que se va vuelve por el lado contrario, a otra altura: así siempre hay los mismos, y repartidos. */
  function reenter(petalo: Petalo) {
    if (petalo.y > height + edge || petalo.y < -edge) {
      petalo.y = petalo.y < 0 ? height + edge : -edge;
      petalo.x = between(0, width);
    }
    if (petalo.x > width + edge || petalo.x < -edge) {
      petalo.x = petalo.x < 0 ? width + edge : -edge;
      petalo.y = between(0, height);
    }
  }

  return {
    petalos: petalos as readonly Petalo[],

    /** Cambió el tamaño de la ventana: se estiran con ella, y siguen repartidos. */
    resize(newWidth: number, newHeight: number) {
      for (const petalo of petalos) {
        petalo.x *= newWidth / width;
        petalo.y *= newHeight / height;
      }
      width = newWidth;
      height = newHeight;
      adjustCount();
    },

    /** Cuántas veces los originales, en número, en tamaño y en velocidad. Los que ya caen siguen donde estaban. */
    configure(options: { amount: number; size: number; speed: number }) {
      amount = options.amount;
      speed = options.speed;
      edge = margin * Math.max(options.size, 1);
      adjustCount();
    },

    advance(elapsed: number) {
      const seconds = Math.min(elapsed, maxStep) * speed;
      time += seconds;
      blow();
      for (const petalo of petalos) {
        move(petalo, seconds);
        reenter(petalo);
      }
    },
  };
}
