import { sitioPrincipal, sitioRespaldo } from "@rice-anime/shared";
import type { PasoState } from "../../shared/emparejador.ts";
import type { StripNotice } from "./components/StatusStrip.tsx";
import { useMainState } from "./useMainState.ts";

/** Cómo va el paso de los Animes que ya seguía al Sitio principal, al día. */
export const usePaso = () =>
  useMainState(window.riceAnime.onPasoChange, window.riceAnime.getPaso, null);

type Paso<Status> = Extract<PasoState, { status: Status }>;

/** Lo que dice la franja mientras se buscan. */
export const pasoRunning = ({ done, total }: Paso<"running">): StripNotice => ({
  tone: "busy",
  title: `Pasando tus Animes a ${sitioPrincipal.name}`,
  detail: `${done} de ${total}. Puedes seguir usando la app.`,
});

/** Lo que se dice al terminar: cuántos pasaron, y cuáles no. */
export function pasoFinished({ passed, siguen }: Omit<Paso<"finished">, "status">) {
  const [first, ...others] = siguen;
  const isOne = siguen.length === 1;
  const conLoSuyo = "con su Episodio de inicio y su historial.";
  const names = others.length > 0 ? `${first} y ${others.length} más` : first;
  const choose = `Si ${isOne ? "" : "alguno sí "}está en ${sitioPrincipal.name}, ábrelo y elige su Ficha.`;
  if (passed === 0) {
    const cuales = isOne ? "cuál es" : "cuáles son";
    const siguenIgual = isOne ? "sigue" : "siguen";
    return {
      title: `Tus Animes siguen con ${sitioRespaldo.name}`,
      text: `No pudimos asegurar ${cuales} en ${sitioPrincipal.name}, y ${siguenIgual} como antes: ${names}. ${choose}`,
    };
  }
  const title = `Tus Animes ya usan ${sitioPrincipal.name}`;
  if (siguen.length === 0) {
    const all = passed === 1 ? "Pasó el que seguías" : `Pasaron los ${passed}`;
    return { title, text: `${all}, ${conLoSuyo}` };
  }
  const some = `${passed === 1 ? "Pasó" : "Pasaron"} ${passed} de ${passed + siguen.length}`;
  const left = `${isOne ? "Sigue" : "Siguen"} con ${sitioRespaldo.name}, como antes: ${names}.`;
  return { title, text: `${some}, ${conLoSuyo} ${left} ${choose}` };
}
