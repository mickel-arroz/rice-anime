const list = new Intl.ListFormat("es");

/** Qué Episodios son, de menor a mayor: "el 7, 8, 10 y 11", o "del 1 al 24" si son seguidos. */
export function numbersText(numbers: number[]) {
  const runs: number[][] = [];
  for (const number of numbers) {
    const run = runs.at(-1);
    if (run && number === (run.at(-1) ?? 0) + 1) run.push(number);
    else runs.push([number]);
  }
  const parts = runs.flatMap((run) =>
    run.length > 2 ? [`del ${run[0]} al ${run.at(-1)}`] : run.map(String),
  );
  const text = list.format(parts);
  return text.startsWith("del") ? text : `el ${text}`;
}

/** Lo mismo, para empezar una frase: "El 7, 8, 10 y 11". */
export const numbersSentence = (numbers: number[]) =>
  numbersText(numbers).replace(/^./, (first) => first.toUpperCase());

/** "1 Anime", "3 Animes". */
export const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** "1 Episodio", "3 Episodios". */
export const episodiosText = (count: number) => plural(count, "Episodio", "Episodios");
