import type { Seguimiento, Sitio } from "@rice-anime/shared";
import type { PasoState } from "../../shared/emparejador.ts";
import type { StripNotice } from "./components/StatusStrip.tsx";
import { namesText } from "./sitios-text.ts";
import { useMainState } from "./useMainState.ts";

/** Cómo va el paso de los Animes que ya seguía al primer Sitio, al día. */
export const usePaso = () =>
  useMainState(window.riceAnime.onPasoChange, window.riceAnime.getPaso, null);

type Paso<Status> = Extract<PasoState, { status: Status }>;

/** Lo que dice la franja mientras se buscan en ese Sitio. */
export const pasoRunning = (
  { done, total }: Paso<"running">,
  hacia: Pick<Sitio, "name">,
): StripNotice => ({
  tone: "busy",
  title: `Pasando tus Animes a ${hacia.name}`,
  detail: `${done} de ${total}. Puedes seguir usando la app.`,
});

/**
 * Con qué Sitios siguen los que no pasaron, por orden. `siguen` son sus títulos. Vacío si no se sabe, y entonces
 * no se dice.
 */
export function sitiosDeLosQueSiguen(
  siguen: string[],
  seguimientos: Pick<Seguimiento, "title" | "sitio">[] | null,
  activos: readonly Sitio[],
) {
  const others = activos.slice(1);
  const found = others.filter(({ id }) =>
    seguimientos?.some(({ title, sitio }) => sitio === id && siguen.includes(title)),
  );
  // Si solo hay otro, es ese.
  return found.length === 0 && others.length === 1 ? others : found;
}

interface DeCualACual {
  /** Con los que siguen los que no pasaron. Vacío si no se sabe. */
  desde: readonly Pick<Sitio, "name">[];
  hacia: Pick<Sitio, "name">;
}

/** Lo que se dice al terminar: cuántos pasaron, y cuáles no. */
export function pasoFinished(
  { passed, siguen }: Omit<Paso<"finished">, "status">,
  { desde, hacia }: DeCualACual,
) {
  const [first, ...others] = siguen;
  const isOne = siguen.length === 1;
  const conLoSuyo = "con su Episodio de inicio y su historial.";
  const names = others.length > 0 ? `${first} y ${others.length} más` : first;
  const choose = `Si ${isOne ? "" : "alguno sí "}está en ${hacia.name}, ábrelo y elige su Ficha.`;
  const isKnown = desde.length > 0;
  if (passed === 0) {
    const cuales = isOne ? "cuál es" : "cuáles son";
    const siguenIgual = isKnown ? `, y ${isOne ? "sigue" : "siguen"} como antes` : "";
    return {
      title: `Tus Animes siguen ${isKnown ? `con ${namesText(desde)}` : "como antes"}`,
      text: `No pudimos asegurar ${cuales} en ${hacia.name}${siguenIgual}: ${names}. ${choose}`,
    };
  }
  const title = `Tus Animes ya usan ${hacia.name}`;
  if (siguen.length === 0) {
    const all = passed === 1 ? "Pasó el que seguías" : `Pasaron los ${passed}`;
    return { title, text: `${all}, ${conLoSuyo}` };
  }
  const some = `${passed === 1 ? "Pasó" : "Pasaron"} ${passed} de ${passed + siguen.length}`;
  const con = isKnown ? ` con ${namesText(desde)},` : "";
  const left = `${isOne ? "Sigue" : "Siguen"}${con} como antes: ${names}.`;
  return { title, text: `${some}, ${conLoSuyo} ${left} ${choose}` };
}
