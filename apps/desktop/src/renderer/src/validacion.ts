import type { FichaRef } from "@rice-anime/shared";
import { useState } from "react";
import {
  externalDiskHint,
  folderProblemText,
  noFolderTitle,
} from "../../shared/avisos-descargas.ts";
import { type DescargasDeEstaPc, enColaDesde, faltanEnEstaPc } from "../../shared/descargas.ts";
import type { Validacion } from "../../shared/validar.ts";
import { numbersText } from "./numeros.ts";

/** Qué pasó al Validar un Anime, mientras se le busca y al terminar. */
export function useValidacion(ficha: FichaRef) {
  /** `null` si no se ha validado, o si ya no viene al caso. */
  const [validacion, setValidacion] = useState<Validacion | "searching" | null>(null);
  return {
    validacion,
    /** `isFolderJustChosen`: la app ya está validando todos en la carpeta que se acaba de elegir. */
    async validar({ isFolderJustChosen = false } = {}) {
      setValidacion("searching");
      const failed = { status: "failed" } as const;
      setValidacion(
        await window.riceAnime.validarAnime(ficha, isFolderJustChosen).catch(() => failed),
      );
    },
    forget: () => setValidacion(null),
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
  return {
    ...validacion,
    faltan: faltanEnEstaPc(ficha, numbers, start, fuentes),
    enCola: enColaDesde(ficha, numbers, start, fuentes),
  };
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
