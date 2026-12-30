import { expect, test } from "vitest";
import { type Fallida, noDescargas, type Terminada } from "../../shared/descargas.ts";
import {
  type AnimeElegible,
  choiceOf,
  confirmText,
  type EstaPc,
  inicioOf,
  inicioText,
  optionText,
  planStart,
  type StartChoice,
} from "./episodio-inicio.ts";

const lunes = "2026-12-21T12:00:00.000Z";
const martes = "2026-12-22T12:00:00.000Z";
const jueves = "2026-12-24T12:00:00.000Z";
const ficha = { sitio: "jkanime", slug: "karin" } as const;
const karin = { ...ficha, title: "Karin", startEpisodio: null };

const desde = (from: number | null = null): StartChoice => ({ option: "from", from });
const nuevos: StartChoice = { option: "new", from: null };

/** Los detectados el lunes, menos los que dice `detectedAt`. */
const list = (numbers: number[], detectedAt: Record<number, string | null> = {}) =>
  numbers.map((number) => ({
    number,
    detectedAt: number in detectedAt ? (detectedAt[number] ?? null) : lunes,
  }));
const seven = list([1, 2, 3, 4, 5, 6, 6.5, 7, 7.5]);
const anime = (more: Partial<AnimeElegible> = {}): AnimeElegible => ({
  ...{ ficha, episodios: seven, isComplete: true, estado: undefined, ...more },
});
/** Descarga sola desde el martes, no tiene nada, y el Anime todavía no se sigue. */
const pc = (more: Partial<EstaPc> = {}): EstaPc => ({
  ...{ downloadsSince: martes, followedAt: null },
  descargas: { ...noDescargas, cola: [] },
  ...more,
});

const bajo = (number: number, problem: "missing" | "changed" | null = null): Terminada => ({
  ...{ ...karin, number, last: null },
  exitosa: {
    ...{ path: `D:\\Anime\\Karin\\${number}.mp4`, problem, alreadyOnDisk: false },
    ...{ finishedAt: jueves, quitada: null },
    origen: { sitio: "jkanime", videoServer: null },
  },
});
const cancelado = (number: number): Terminada => ({
  ...{ ...karin, number, exitosa: null },
  last: { status: "cancelled", finishedAt: jueves },
});
const fallido = (number: number, reason: Fallida["fallo"]["reason"] = "network"): Terminada => ({
  ...{ ...karin, number, exitosa: null },
  last: {
    ...{ status: "failed", attempts: 4, finishedAt: jueves },
    fallo: { reason, sitios: [], path: null, saved: null },
  },
});
const enCola = (number: number) => ({
  ...{ ...karin, fichas: [ficha] },
  episodios: [{ number, isRequested: false, isAgain: false, readyAt: null }],
});

/** Qué bajaría al elegir "Desde un Episodio". */
const bajan = (de: AnimeElegible, en: EstaPc, from: number | null = null) =>
  planStart(de, en, desde(from)).from.bajan;
const textOf = (de: AnimeElegible, en: EstaPc, choice: StartChoice) =>
  optionText(planStart(de, en, choice).chosen);

test("sin pulsar ninguna casilla propone el último Episodio no especial", () => {
  const plans = planStart(anime(), pc(), desde());

  expect(plans.from.start).toBe(7);
  expect(optionText(plans.from)).toBe(
    "Baja el 7, y los que salgan después. No se repite lo que ya bajó, está en camino o tienes en tu carpeta.",
  );
  expect(confirmText(plans)).toBe("desde el 7");
});

test("las dos opciones dicen a la vez qué bajaría con cada una, sin contar los especiales", () => {
  const plans = planStart(anime(), pc(), desde(5));

  expect(optionText(plans.from)).toBe(
    "Bajan 3, del 5 al 7, y los que salgan después. No se repite lo que ya bajó, está en camino o tienes en tu carpeta.",
  );
  expect(plans.new && optionText(plans.new)).toBe(
    "Nada de lo publicado. Empieza en el 8, cuando salga.",
  );
});

test("los que ningún Sitio puede dar ahora no bajan, ni quedan en los que faltan", () => {
  const { from } = planStart(anime({ noDisponibles: [6] }), pc(), desde(5));
  expect(from.bajan).toEqual([5, 7]);
  expect(from.quedan).toEqual([]);
  const enOtra = planStart(anime({ noDisponibles: [6] }), pc({ followedAt: lunes }), desde(5));
  expect(enOtra.from.quedan).toEqual([5, 7]);
});

test("con “Solo los nuevos” se conserva el Episodio que se había elegido", () => {
  const plans = planStart(anime(), pc(), { option: "new", from: 5 });

  expect(confirmText(plans)).toBe("solo los nuevos");
  expect(plans.chosen.start).toBe(8);
  expect(plans.from.start).toBe(5);
});

test("una PC que no descarga sola no baja nada, y lo dice", () => {
  const en = pc({ downloadsSince: null });

  expect(bajan(anime(), en, 5)).toEqual([]);
  expect(textOf(anime(), en, desde(5))).toBe(
    "Aquí no baja nada: esta PC no descarga sola. En las que sí, desde el 5.",
  );
  expect(textOf(anime(), en, nuevos)).toBe(
    "Aquí no baja nada: esta PC no descarga sola. En las que sí, desde el 8, cuando salga.",
  );
});

test("al seguir uno nuevo baja todo desde el inicio, aunque se detectara antes de que esta PC descargara", () => {
  expect(bajan(anime(), pc(), 5)).toEqual([5, 6, 7]);
});

test("al cambiar el inicio de uno que se sigue desde después de activar las Descargas, igual", () => {
  expect(bajan(anime(), pc({ followedAt: jueves }), 5)).toEqual([5, 6, 7]);
});

test("al cambiar el de uno que se seguía antes, solo baja lo que se detectó después; lo demás queda en los que faltan", () => {
  const de = anime({ episodios: list([1, 2, 3, 4, 5, 6, 7], { 6: jueves, 7: null }) });
  const en = pc({ followedAt: lunes });
  const { from } = planStart(de, en, desde(3));

  // El 7 todavía no lo guardó la API: es ahora cuando se detecta.
  expect(from.bajan).toEqual([6, 7]);
  expect(from.quedan).toEqual([3, 4, 5]);
  expect(optionText(from)).toBe(
    "Bajan 2, el 6 y 7, y los que salgan después. Del 3 al 5 no bajan solos: quedan en los que faltan. No se repite lo que ya bajó, está en camino o tienes en tu carpeta.",
  );
  expect(from.stateOf(4)).toBe("off");
  expect(from.stateOf(6)).toBe("queued");
});

test("no cuenta lo que ya bajó, lo que está en la Cola ni lo cancelado", () => {
  const en = pc({
    descargas: {
      ...noDescargas,
      current: { ...karin, number: 1, stage: { name: "verifying" } },
      cola: [enCola(2)],
      terminadas: [bajo(3), bajo(4, "missing"), bajo(5, "changed"), cancelado(6), fallido(7)],
    },
  });
  const { from } = planStart(anime(), en, desde(1));

  // El fallido vuelve a intentarse; el que se borró o cambió, no.
  expect(from.bajan).toEqual([7]);
  expect(optionText(from)).toBe(
    "Baja el 7, y los que salgan después. El 6 no baja solo: queda en los que faltan. No se repite lo que ya bajó, está en camino o tienes en tu carpeta.",
  );
  expect([1, 2, 3, 4, 5, 6, 6.5, 7].map(from.stateOf)).toEqual([
    ...["downloading", "queued", "downloaded", "missing", "changed", "cancelled"],
    ...["special", "queued"],
  ]);
});

test("el que falló por un archivo que no es de la app no baja hasta que el Usuario lo mueva", () => {
  const en = pc({
    descargas: { ...noDescargas, cola: [], terminadas: [fallido(7, "foreign-file")] },
  });

  expect(bajan(anime(), en)).toEqual([]);
});

test("si no queda nada que bajar, lo dice", () => {
  const en = pc({ descargas: { ...noDescargas, cola: [], terminadas: [bajo(7)] } });

  expect(textOf(anime(), en, desde())).toBe(
    "Por ahora no baja ninguno, solo los que salgan después. No se repite lo que ya bajó, está en camino o tienes en tu carpeta.",
  );
  expect(textOf(anime({ estado: "finished" }), en, desde())).toBe(
    "No baja ninguno. No se repite lo que ya bajó, está en camino o tienes en tu carpeta.",
  );
});

test("adelantar el inicio saca de la Cola los anteriores, menos lo pedido a mano", () => {
  const en = pc({
    followedAt: jueves,
    descargas: {
      ...noDescargas,
      cola: [enCola(2), enCola(3), enCola(6)],
      pedidos: [{ ...ficha, number: 3 }],
    },
  });
  const plans = planStart(anime(), en, desde(5));

  expect([2, 3, 5, 6].map(plans.from.stateOf)).toEqual(["off", "queued", "queued", "queued"]);
  expect([2, 3, 5, 6].map((number) => plans.new?.stateOf(number))).toEqual([
    "off",
    "queued",
    "off",
    "off",
  ]);
});

test("también salen el que está bajando y el que te espera, si no se pidieron a mano", () => {
  const verification = { name: "verification", sitio: "jkanime" } as const;
  const con = (pedidos: number[]) =>
    planStart(
      anime(),
      pc({
        followedAt: jueves,
        descargas: {
          ...{ ...noDescargas, cola: [] },
          current: { ...karin, number: 3, stage: { name: "verifying" } },
          apartados: [{ ...karin, number: 4, cause: verification, enPrincipal: "no-anime" }],
          pedidos: pedidos.map((number) => ({ ...ficha, number })),
        },
      }),
      desde(5),
    ).from;

  expect([3, 4].map(con([]).stateOf)).toEqual(["off", "off"]);
  expect([3, 4].map(con([3]).stateOf)).toEqual(["downloading", "off"]);
  expect([3, 4].map(con([4]).stateOf)).toEqual(["off", "apart"]);
});

test("sin saber qué está en la Cola no da una cifra", () => {
  const en = pc({ descargas: noDescargas });

  expect(textOf(anime(), en, desde(5))).toBe(
    "No sabemos cuántos bajarán: falta comprobar qué le toca a esta PC.",
  );
});

test("con la lista a medio leer no supone cuál es el último, pero deja elegir una casilla", () => {
  const de = anime({ isComplete: false });

  const plans = planStart(de, pc(), desde());
  expect(plans.from.start).toBeNull();
  expect(plans.new?.start).toBeNull();
  expect(optionText(plans.from)).toBe(
    "Pulsa una casilla. Todavía no sabemos cuál es el último Episodio en jkanime.",
  );
  expect(textOf(de, pc(), nuevos)).toBe(
    "Todavía no sabemos cuál es el último Episodio en jkanime.",
  );
  expect(confirmText(plans)).toBeNull();
  expect(textOf(de, pc(), desde(5))).toBe(
    "Bajan al menos 3, del 5 al 7, y los que salgan después. No se repite lo que ya bajó, está en camino o tienes en tu carpeta.",
  );
});

test("si aparecen Episodios al terminar la lectura, lo elegido se conserva y lo propuesto se corrige", () => {
  const de = anime({ episodios: [...seven, ...list([8, 9])] });

  expect(planStart(de, pc(), desde(5)).from.start).toBe(5);
  expect(planStart(de, pc(), desde()).from.start).toBe(9);
});

test.each([[[]], [[0.5]]])("sin Episodios que elegir (%j) empieza en el 1", (numbers) => {
  const plans = planStart(anime({ episodios: list(numbers) }), pc(), desde());

  expect(plans.from.start).toBe(1);
  expect(optionText(plans.from)).toBe("Todavía no hay Episodios: empieza en el 1, cuando salga.");
  const reading = anime({ episodios: list(numbers), isComplete: false });
  expect(planStart(reading, pc(), desde()).from.start).toBeNull();
  expect(textOf(reading, pc(), desde())).toBe("Todavía no sabemos qué Episodios tiene en jkanime.");
});

test("de uno finalizado solo se elige desde qué Episodio, y no promete más", () => {
  const plans = planStart(anime({ estado: "finished" }), pc(), desde(5));

  expect(plans.new).toBeNull();
  expect(optionText(plans.chosen)).toBe(
    "Bajan 3, del 5 al 7. No se repite lo que ya bajó, está en camino o tienes en tu carpeta.",
  );
  expect(confirmText(plans)).toBe("desde el 5");
});

test("si termina con “Solo los nuevos” elegido, vale el Episodio que se había elegido o, sin ninguno, el último", () => {
  const de = anime({ estado: "finished" });

  expect(confirmText(planStart(de, pc(), { option: "new", from: 5 }))).toBe("desde el 5");
  expect(confirmText(planStart(de, pc(), nuevos))).toBe("desde el 7");
});

test("si otra Ficha del Anime llega más lejos que la elegida, también cuenta lo que baja de ella", () => {
  const de = anime({ episodios: list([1, 2, 3]), deOtras: list([1, 2, 3, 4, 5]) });
  const plans = planStart(de, pc(), nuevos);

  expect(plans.from.start).toBe(3);
  expect(plans.from.bajan).toEqual([3, 4, 5]);
  expect(plans.chosen.start).toBe(4);
  expect(optionText(plans.chosen)).toBe(
    "Bajan 2, el 4 y 5, y los que salgan después. No se repite lo que ya bajó, está en camino o tienes en tu carpeta.",
  );
});

test.each([
  [9, 12, { option: "from", from: 9 }],
  [13, 12, { option: "new", from: null }],
  [1, null, { option: "from", from: 1 }],
] as const)(
  "al cambiar un inicio en el %d, con el último en el %s, parte del que tiene",
  (start, last, choice) => {
    expect(choiceOf(start, last)).toEqual(choice);
  },
);

test.each([
  [{ number: 9, isSoloNuevos: false }, 12, "Sigues desde el 9"],
  [{ number: 13, isSoloNuevos: false }, 12, "Sigues solo los nuevos, desde el 13"],
  // Está finalizado: el 13 no existe.
  [{ number: 13, isSoloNuevos: true }, 12, "Sigues solo los nuevos"],
  [{ number: 1, isSoloNuevos: false }, null, "Sigues desde el 1"],
] as const)("con el inicio %j y el último en el %s dice “%s”", (inicio, last, text) => {
  expect(inicioText(inicio, last)).toBe(text);
});

test.each([
  ["finished", 13, 12, true],
  ["finished", 12, 12, false],
  ["airing", 13, 12, false],
  [undefined, 13, 12, false],
] as const)(
  "con estado %s, inicio %d y último %d: sigue solo lo que no se espera, %s",
  (estado, startEpisodio, number, expected) => {
    const lastEpisodio = { number, detectedAt: "2026-12-25T10:00:00.000Z" };
    expect(inicioOf({ estado, startEpisodio, lastEpisodio }).isSoloNuevos).toBe(expected);
  },
);
