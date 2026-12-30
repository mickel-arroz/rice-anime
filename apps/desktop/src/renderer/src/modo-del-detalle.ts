import { isSpecial } from "@rice-anime/shared";
import type { StartChoice } from "./episodio-inicio.ts";
import { type SueltosMarcados, sinMarcar } from "./sueltos.ts";

/** Se elige para empezar a seguir el Anime, o para cambiar el inicio del que ya sigue. */
export type EleccionKind = "follow" | "change";

/** Lo que hace el Usuario en el Detalle de un Anime. Solo una cosa a la vez. */
export type Modo =
  | { name: "ver" }
  /** Elige desde cuándo se sigue. */
  | { name: "inicio"; kind: EleccionKind; choice: StartChoice }
  /** Elige sueltos. `asking`: los que se están pidiendo; al entrar en la cola dejan de poder elegirse. */
  | { name: "sueltos"; marcados: SueltosMarcados; asking: number[] | null }
  /** Pidió esos de un Anime que no sigue: se le pregunta si también quiere seguirlo. */
  | { name: "pregunta"; numbers: number[] };

export interface Detalle {
  modo: Modo;
  /**
   * La casilla abierta. `isPressed`: la pulsó el Usuario. Si no, solo sigue abierta porque hizo algo en ella. `null`:
   * la abre la app. `"closed"`: la cerró el Usuario, y no se abre ninguna.
   */
  casilla: { number: number; isPressed: boolean } | "closed" | null;
  /** De dónde acaba de salir: el foco vuelve al botón que lo abrió. */
  vuelveDe: "change" | "sueltos" | null;
}

const ver: Modo = { name: "ver" };
export const alAbrir: Detalle = { modo: ver, casilla: null, vuelveDe: null };

export type DetalleAction =
  /** "Estoy viendo", o que sí quiere seguirlo: se propone la casilla que pulsó o, si no, el último. */
  | { type: "follow" }
  /** "Cambiar el inicio", desde el que tiene. */
  | { type: "change"; choice: StartChoice }
  | { type: "choose"; choice: Partial<StartChoice> }
  /** "Elegir sueltos". */
  | { type: "sueltos" }
  | { type: "mark"; mark: (marcados: SueltosMarcados) => SueltosMarcados }
  /** Pide los que eligió. Con `null`, no se pudo: siguen elegidos. */
  | { type: "asking"; numbers: number[] | null }
  /** Esos ya están en la cola, también si es uno solo pedido desde su casilla. `canFollow`: se puede preguntar. */
  | { type: "asked"; numbers: number[]; canFollow: boolean }
  /** Terminó con ese modo. Si ya está en otro, no cambia nada. */
  | { type: "leave"; name: Modo["name"] }
  /** Lo siguió o lo dejó de ver otro Dispositivo, y lo que hacía ya no viene al caso. */
  | { type: "expire" }
  /** Pulsa una casilla: la abre o, si ya lo estaba, la cierra. */
  | { type: "press"; number: number; isOpen: boolean }
  /** Hizo algo en una casilla sin pulsarla: que no salte a otra. */
  | { type: "keep"; number: number };

export function reduceDetalle(state: Detalle, action: DetalleAction): Detalle {
  const { modo } = state;
  const casilla = state.casilla === "closed" ? null : state.casilla;
  const enter = (next: Modo): Detalle => ({ ...state, modo: next, vuelveDe: null });
  switch (action.type) {
    case "follow": {
      const from = casilla?.isPressed && !isSpecial(casilla.number) ? casilla.number : null;
      return enter({ name: "inicio", kind: "follow", choice: { option: "from", from } });
    }
    case "change":
      return enter({ name: "inicio", kind: "change", choice: action.choice });
    case "choose":
      if (modo.name !== "inicio") return state;
      return { ...state, modo: { ...modo, choice: { ...modo.choice, ...action.choice } } };
    case "sueltos":
      return enter({ name: "sueltos", marcados: sinMarcar, asking: null });
    case "mark":
      if (modo.name !== "sueltos") return state;
      return { ...state, modo: { ...modo, marcados: action.mark(modo.marcados) } };
    case "asking":
      return modo.name === "sueltos"
        ? { ...state, modo: { ...modo, asking: action.numbers } }
        : state;
    case "asked": {
      // Una pregunta no interrumpe lo que esté eligiendo.
      if (modo.name === "inicio" || (modo.name === "sueltos" && !modo.asking)) return state;
      const next = action.canFollow ? { name: "pregunta" as const, numbers: action.numbers } : ver;
      return { ...left(state), modo: next };
    }
    case "leave":
      return modo.name === action.name ? left(state) : state;
    case "expire":
      return { ...state, modo: ver, vuelveDe: null };
    case "press":
      return {
        ...state,
        casilla: action.isOpen ? "closed" : { number: action.number, isPressed: true },
      };
    case "keep":
      if (casilla?.number === action.number) return state;
      return { ...state, casilla: { number: action.number, isPressed: false } };
  }
}

function left(state: Detalle): Detalle {
  const { modo } = state;
  if (modo.name === "ver") return state;
  const isChange = modo.name === "inicio" && modo.kind === "change";
  const vuelveDe = modo.name === "sueltos" ? "sueltos" : isChange ? "change" : null;
  return { ...state, modo: ver, vuelveDe };
}

/** Si lo que hace sigue viniendo al caso. `isFollowed` es `null` si no se sabe si sigue el Anime. */
export function isVigente(modo: Modo, isFollowed: boolean | null) {
  if (isFollowed === null || modo.name === "ver" || modo.name === "sueltos") return true;
  return (modo.name === "inicio" && modo.kind === "change") === isFollowed;
}
