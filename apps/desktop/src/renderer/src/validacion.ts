import type { FichaRef } from "@rice-anime/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CarpetaRaiz } from "../../shared/ajustes.ts";
import {
  externalDiskHint,
  folderProblemText,
  noFolderTitle,
} from "../../shared/avisos-descargas.ts";
import { type DescargasDeEstaPc, pendientesEnEstaPc } from "../../shared/descargas.ts";
import type { Validacion } from "../../shared/validar.ts";
import { numbersText } from "./numeros.ts";

export type ValidacionDeAnime = ReturnType<typeof useValidacion>;

/**
 * Qué pasó al Validar un Anime, mientras se le busca y al terminar. Solo vale para esa Ficha, en esa Carpeta raíz y
 * mientras lo siga.
 */
export function useValidacion({ sitio, slug }: FichaRef, isFollowed: boolean) {
  /** `null` si no se ha validado, o si ya no viene al caso. Mientras se busca otra vez, la anterior. */
  const [validacion, setValidacion] = useState<Validacion | null>(null);
  const [isSearching, setSearching] = useState(false);
  /** Lo que responda una búsqueda anterior ya no cuenta. */
  const search = useRef(0);
  const forget = useCallback(() => {
    search.current += 1;
    setValidacion(null);
    setSearching(false);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: lo que se supo de otro Anime, o de antes de dejarlo de ver, no vale.
  useEffect(() => {
    let path: string | null | undefined;
    // No espera a que se pinte: al elegir otra carpeta, se valida en cuanto se sabe.
    const learn = (carpeta: CarpetaRaiz | null) => {
      const next = carpeta?.path ?? null;
      if (path !== undefined && next !== path) forget();
      path = next;
    };
    const unsubscribe = window.riceAnime.onCarpetaRaizChange(learn);
    window.riceAnime.getCarpetaRaiz().then(learn);
    return () => {
      unsubscribe();
      forget();
    };
  }, [sitio, slug, isFollowed, forget]);

  return {
    validacion,
    isSearching,
    /** `isFolderJustChosen`: la app ya está validando todos en la carpeta que se acaba de elegir. */
    async validar({ isFolderJustChosen = false } = {}) {
      search.current += 1;
      const mine = search.current;
      setSearching(true);
      const failed = { status: "failed" } as const;
      const found = await window.riceAnime
        .validarAnime({ sitio, slug }, isFolderJustChosen)
        .catch(() => failed);
      if (search.current !== mine) return;
      setValidacion(found);
      setSearching(false);
    },
    forget,
  };
}

/**
 * El mismo resultado, con lo que falta ahora: lo que estaba en la cola pudo bajar o fallar, y lo que faltaba,
 * pedirse. `start` es el Episodio de inicio, si todavía lo sigue.
 */
export function validacionAhora(
  validacion: Validacion,
  ficha: FichaRef,
  start: number | undefined,
  fuentes: DescargasDeEstaPc,
): Validacion {
  if (validacion.status !== "done" || !validacion.faltan || !fuentes.cola) return validacion;
  const numbers = [...validacion.faltan, ...validacion.enCola].toSorted((a, b) => a - b);
  return { ...validacion, ...pendientesEnEstaPc(ficha, numbers, start, fuentes) };
}

/** Lo que se dice si todos los que faltan ya están en la cola. */
export const enColaText = (count: number) =>
  count === 1 ? "El que falta ya está en la cola." : `Los ${count} que faltan ya están en la cola.`;

/** Lo que se dice al terminar. `system` es el nombre del sistema: "Windows". */
export function validacionInfo(validacion: Validacion, system: string) {
  switch (validacion.status) {
    case "done":
      return doneInfo(validacion);
    case "no-folder": {
      const { path, problem } = validacion;
      const hint = path !== null && problem === "missing" ? ` ${externalDiskHint}.` : "";
      return { title: noFolderTitle(problem), text: `${folderProblemText(path, problem)}.${hint}` };
    }
    case "unreadable":
      return {
        title: "No pudimos leer la Carpeta raíz",
        text: `${system} no dejó leer ${validacion.path}.`,
      };
    case "failed":
      return {
        title: "No pudimos validar",
        text: "No sabemos qué Episodios tiene este Anime o cuáles ya bajaste. Inténtalo de nuevo.",
      };
  }
}

function doneInfo(done: Extract<Validacion, { status: "done" }>) {
  const { nuevos, enCarpeta, faltan, enCola } = done;
  const count = nuevos.length;
  const left = () => {
    // Sin saber qué está en cola, tampoco se sabe qué falta.
    if (!faltan) return "";
    if (faltan.length === 0) {
      return enCola.length > 0 ? enColaText(enCola.length) : "Ya no falta ninguno.";
    }
    return `${faltan.length === 1 ? "Falta" : "Faltan"} ${faltan.length}: ${numbersText(faltan)}.`;
  };
  const found = () => {
    if (count > 0) {
      const marked = `Marcamos como ${count === 1 ? "descargado" : "descargados"}`;
      return [`Encontramos ${count} en tu carpeta`, `${marked} ${numbersText(nuevos)}.`] as const;
    }
    if (enCarpeta === 0) return ["No encontramos ninguno en tu carpeta", ""] as const;
    return [
      "No encontramos ninguno nuevo en tu carpeta",
      enCarpeta === 1
        ? "El que hay ya estaba marcado."
        : `Los ${enCarpeta} que hay ya estaban marcados.`,
    ] as const;
  };
  const [title, text] = found();
  return { title, text: [text, left()].filter(Boolean).join(" ") };
}
