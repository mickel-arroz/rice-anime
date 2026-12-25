import { PageChangedError } from "../adapter.ts";

/** Más que de sobra para los datos de una página, y lejos de llenar la pila. */
const maxDepth = 100;

const spaces = /\s*/y;
const string = /"(?:[^"\\\p{Cc}]|\\.)*"/uy;
const number = /-?(?:0|[1-9]\d*|(?=\.\d))(?:\.\d+)?(?:e[+-]?\d+)?(?![\w$.])/iy;
const constant = /(?:null|true|false|void 0)(?![\w$.])/y;
const name = /[A-Za-z_$][\w$]*/y;

const constants: Record<string, unknown> = { null: null, true: true, false: false };

/**
 * Lee el primer valor de un texto en JavaScript, como los que escribe SvelteKit, sin ejecutar nada: es
 * contenido no confiable. Solo admite objetos, listas, textos, números, `null`, `true`, `false` y
 * `void 0`; con cualquier otra cosa falla con `PageChangedError`.
 */
export function readLiteral(text: string): unknown {
  let at = 0;

  function fail(): never {
    throw new PageChangedError(
      `Los datos de la página tienen otra forma: ${text.slice(at, at + 40)}`,
    );
  }
  /** Lo que haya aquí con esa forma, y avanza. */
  function take(shape: RegExp): string | null {
    shape.lastIndex = at;
    const found = shape.exec(text)?.[0] ?? null;
    if (found !== null) at += found.length;
    return found;
  }
  /** Si lo siguiente es ese signo, avanza. */
  function skip(sign: string) {
    take(spaces);
    if (text[at] !== sign) return false;
    at++;
    return true;
  }
  /** Los elementos separados por comas, hasta el signo que cierra. */
  function readUntil<T>(close: string, readOne: () => T): T[] {
    const all: T[] = [];
    if (skip(close)) return all;
    do all.push(readOne());
    while (skip(","));
    return skip(close) ? all : fail();
  }
  function readString() {
    const quoted = take(string);
    if (quoted === null) return null;
    try {
      return JSON.parse(quoted) as string;
    } catch {
      return fail();
    }
  }
  function readField(depth: number): [string, unknown] {
    take(spaces);
    const key = readString() ?? take(name) ?? fail();
    return skip(":") ? [key, readValue(depth)] : fail();
  }
  function readValue(depth: number): unknown {
    if (depth > maxDepth) fail();
    // `fromEntries` y no una asignación: con `__proto__` cambiaría el objeto.
    if (skip("{")) return Object.fromEntries(readUntil("}", () => readField(depth + 1)));
    if (skip("[")) return readUntil("]", () => readValue(depth + 1));
    const word = take(constant);
    if (word !== null) return constants[word];
    const digits = take(number);
    if (digits) return Number(digits);
    return readString() ?? fail();
  }
  return readValue(0);
}
