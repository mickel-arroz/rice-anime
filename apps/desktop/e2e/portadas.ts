/* Carátulas inventadas para las capturas del README. */

interface Escena {
  /** El cielo, de arriba abajo. */
  sky: [string, string, string];
  /** Las montañas, de la más lejana a la más cercana. */
  hills: [string, string, string];
  sun: string;
  /** Lo que hay delante. */
  front: string;
}

/** Un faro en su roca, con la luz encendida. */
const faro = (light: string) => `
  <path d="M132 118 0 78v52Z M132 118 200 92v44Z" fill="${light}" opacity=".35"/>
  <path d="M122 128h20l7 112h-34Z" fill="#fff4e6"/><path d="M119 170h26l2 24h-30Z" fill="#d2474f"/>
  <path d="M120 128h24v-20h-24Z" fill="#26304f"/><circle cx="132" cy="118" r="6" fill="${light}"/>
  <path d="M116 108h32l-16-14Z" fill="#d2474f"/><path d="M88 250q44-34 88 0v44H88Z" fill="#141a30"/>`;
/** Un tren con las ventanas encendidas, sobre un puente. */
const tren = `
  <path d="M0 214h200v9H0Z" fill="#161129"/>
  <path d="M20 223v71M70 223v71M120 223v71M170 223v71" stroke="#161129" stroke-width="7"/>
  <path d="M-6 184h150q26 0 34 30H-6Z" fill="#e8663c"/><path d="M-6 204h180l4 10H-6Z" fill="#8e2f33"/>
  <path d="M8 190h22v11H8ZM40 190h22v11H40ZM72 190h22v11H72ZM104 190h22v11h-22ZM138 190h10q9 2 13 11h-23Z" fill="#ffe9a8"/>`;
/** Una rama de ciruelo en flor. */
const flor = (x: number, y: number, r: number) =>
  `${[0, 72, 144, 216, 288]
    .map(
      (turn) =>
        `<ellipse cx="${x}" cy="${y - r}" rx="${r * 0.7}" ry="${r}" transform="rotate(${turn} ${x} ${y})" fill="#ffc2d4"/>`,
    )
    .join("")}<circle cx="${x}" cy="${y}" r="${r * 0.45}" fill="#c93f68"/>`;
const rama = `
  <path d="M204 60Q140 84 96 70T10 112M120 74q-10 34-44 48M160 76q-4 40 6 64" stroke="#2a1520" stroke-width="7" fill="none" stroke-linecap="round"/>
  ${flor(92, 70, 11)}${flor(30, 100, 9)}${flor(78, 122, 12)}${flor(150, 78, 10)}${flor(166, 138, 11)}${flor(124, 100, 7)}${flor(54, 84, 7)}`;
/** Un planeta con su anillo. */
const planeta = `
  <circle cx="100" cy="138" r="50" fill="#ff9d76"/><path d="M53 122q46 22 95 4M51 146q50 22 98 2" stroke="#e8663c" stroke-width="9" fill="none" opacity=".6"/>
  <ellipse cx="100" cy="138" rx="88" ry="19" fill="none" stroke="#ffe3c2" stroke-width="6" transform="rotate(-18 100 138)" stroke-dasharray="190 90"/>`;
/** Nubes, con una aguja y su hilo. */
const nubes = `
  <path d="M20 190q0-30 32-30 10-28 42-22 34-14 46 22 36-2 36 30Z" fill="#fff"/><path d="M-10 236q4-26 34-24 14-24 42-14 28-10 38 16 26-2 26 22Z" fill="#e3f0ff"/>
  <path d="M150 52 96 176" stroke="#5a6b94" stroke-width="5" stroke-linecap="round"/><path d="M149 56q-60-30-90 6t26 70 10 60" stroke="#e8577e" stroke-width="3" fill="none"/>`;
/** Luciérnagas sobre la hierba. */
const luciernagas = [
  ...[
    [40, 120, 5],
    [92, 86, 7],
    [150, 128, 6],
    [70, 176, 8],
    [128, 190, 5],
    [170, 74, 4],
  ],
  ...[
    [24, 66, 4],
    [108, 142, 4],
  ],
]
  .map(
    ([x, y, r = 0]) =>
      `<circle cx="${x}" cy="${y}" r="${r * 3}" fill="#ffe66d" opacity=".22"/><circle cx="${x}" cy="${y}" r="${r}" fill="#fff3a8"/>`,
  )
  .join("");
/** Un satélite. */
const satelite = `
  <g transform="rotate(-24 100 130)"><path d="M18 114h50v32H18ZM132 114h50v32h-50Z" fill="#4c78d8"/><path d="M34 114v32M51 114v32M149 114v32M166 114v32M18 130h50M132 130h50" stroke="#a9c5ff" stroke-width="2"/>
  <path d="M68 126h64v8H68Z" fill="#c9d3ea"/><rect x="82" y="104" width="36" height="52" rx="6" fill="#f2f5fc"/><circle cx="100" cy="122" r="8" fill="#ffb454"/></g>`;
/** Un invernadero entre plantas. */
const invernadero = `
  <path d="M44 236v-70l56-44 56 44v70Z" fill="#d9fff0" opacity=".85"/><path d="M44 236v-70l56-44 56 44v70ZM100 122v114M44 166h112M72 144v92M128 144v92M44 200h112" fill="none" stroke="#2d6a57" stroke-width="4"/>
  <path d="M20 250q-6-44 20-60 4 40-8 60ZM176 250q8-50-18-66-6 40 8 66ZM84 236q-6-26 16-40 20 14 14 40Z" fill="#1d4f40"/>`;

const noche: Escena["sky"] = ["#141432", "#33306b", "#8d5a97"];
const escenas: Record<number, Escena> = {
  1: {
    sky: ["#1b2350", "#5b4b8a", "#f29f8b"],
    hills: ["#6a5a94", "#3f3f73", "#262a52"],
    sun: "#ffd9a8",
    front: faro("#ffe9a0"),
  },
  2: { sky: noche, hills: ["#4b3f7a", "#332c5e", "#211c43"], sun: "#fdf3d0", front: tren },
  3: {
    sky: ["#f7d9d0", "#f3b2b0", "#d9768c"],
    hills: ["#c06a84", "#8f4767", "#5d2c49"],
    sun: "#fff3ea",
    front: rama,
  },
  4: {
    sky: ["#0d1030", "#1f2a66", "#3f4fa3"],
    hills: ["#2c3678", "#1d2456", "#12163a"],
    sun: "#0d1030",
    front: planeta,
  },
  5: {
    sky: ["#7fb6ee", "#a9d2f8", "#e9f4ff"],
    hills: ["#8fb9e0", "#6b98c9", "#4d79ad"],
    sun: "#fff6d6",
    front: nubes,
  },
  6: {
    sky: ["#0c1f2b", "#12403f", "#1f6b57"],
    hills: ["#155045", "#0e3a34", "#082722"],
    sun: "#eaf7d4",
    front: luciernagas,
  },
  7: {
    sky: ["#0b0f24", "#14224f", "#2a5a9c"],
    hills: ["#24508c", "#17356a", "#0e2147"],
    sun: "#dfe9ff",
    front: satelite,
  },
  8: {
    sky: ["#ffe7b8", "#ffd08f", "#f7a97a"],
    hills: ["#a8b56a", "#6f9358", "#3f6b4a"],
    sun: "#fffaf0",
    front: invernadero,
  },
  9: {
    sky: ["#a7dcea", "#d5f0ee", "#ffe6c9"],
    hills: ["#7fb7c4", "#4f8fa6", "#2f6680"],
    sun: "#fff8e1",
    front: faro("#ffffff"),
  },
  10: {
    sky: ["#0d0f22", "#2a1f4d", "#a3425f"],
    hills: ["#5c2d57", "#3a1f45", "#201330"],
    sun: "#ffc27d",
    front: faro("#ffd36b"),
  },
  11: {
    sky: ["#243b7a", "#5f8fd0", "#ffd7b0"],
    hills: ["#6f8fc4", "#466aa4", "#2a467c"],
    sun: "#fff0c9",
    front: faro("#fff6bf"),
  },
};

/** La carátula de ese número, a 200 × 294. */
export function portada(id: number) {
  const { sky, hills, sun, front } = escenas[id] ?? (escenas[1] as Escena);
  const paths = [
    "M0 190 42 150 78 176 124 128 168 172 200 146V294H0Z",
    "M0 222Q36 184 74 212T146 200 200 214V294H0Z",
    "M0 258Q54 226 104 248T200 238V294H0Z",
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 294" preserveAspectRatio="xMidYMid slice">
    <linearGradient id="s" x2="0" y2="1">${sky.map((color, index) => `<stop offset="${index / 2}" stop-color="${color}"/>`).join("")}</linearGradient>
    <rect width="200" height="294" fill="url(#s)"/><circle cx="62" cy="74" r="27" fill="${sun}"/>
    ${paths.map((path, index) => `<path d="${path}" fill="${hills[index]}"/>`).join("")}${front}
  </svg>`;
}
