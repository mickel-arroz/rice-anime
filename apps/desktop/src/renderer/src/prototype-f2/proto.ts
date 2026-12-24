// PROTOTIPO. Estado en memoria compartido por las tres variantes; la navegación vive en la URL.
import { useEffect, useMemo, useState } from "react";
import { type Anime, animes, findAnime, latest, searchAnimes } from "./data.ts";

export const scenarios = {
  datos: "Con datos",
  revisando: "Revisión en curso",
  verificacion: "Pide verificación",
  cargando: "Cargando",
  vacio: "Vacío (primer uso)",
  error: "jkanime no responde",
} as const;
export type Scenario = keyof typeof scenarios;
export type View = "viendo" | "ultimos" | "buscar" | "cuenta";

export interface Revision {
  kind: "idle" | "running" | "waiting" | "never";
  short: string;
  last: string;
  next: string;
  /** Avance de las 4 horas, o de la Revisión si está en curso (0 a 1). */
  progress: number;
}

const revisions: Record<Scenario, Revision> = {
  datos: {
    kind: "idle",
    short: "Próxima Revisión en 1 h 50 min",
    last: "Hoy, 14:20",
    next: "Hoy, 18:20",
    progress: 0.54,
  },
  cargando: {
    kind: "idle",
    short: "Próxima Revisión en 1 h 50 min",
    last: "Hoy, 14:20",
    next: "Hoy, 18:20",
    progress: 0.54,
  },
  error: {
    kind: "idle",
    short: "Próxima Revisión en 1 h 50 min",
    last: "Hoy, 14:20",
    next: "Hoy, 18:20",
    progress: 0.54,
  },
  revisando: {
    kind: "running",
    short: "Revisando jkanime",
    last: "Hoy, 14:20",
    next: "En curso",
    progress: 0.4,
  },
  verificacion: {
    kind: "waiting",
    short: "La Revisión espera la verificación",
    last: "Hoy, 14:20",
    next: "Al pasar la verificación",
    progress: 0.4,
  },
  vacio: {
    kind: "never",
    short: "Aún no hubo ninguna Revisión",
    last: "Ninguna todavía",
    next: "En unos minutos",
    progress: 0,
  },
};

const initialFollows: Record<string, number> = {
  "faro-de-sal": 9,
  "los-mil-mares": 1120,
  "kitsune-express": 1,
  "club-de-astronomia": 25,
  "acero-y-ciruelo": 14,
};

const variants = ["A", "B", "C"] as const;
export type Variant = (typeof variants)[number];

function readUrl() {
  const params = new URLSearchParams(location.search);
  const variant = params.get("variant") as Variant;
  const scenario = params.get("escenario") as Scenario;
  const view = params.get("pantalla") as View;
  return {
    variant: variants.includes(variant) ? variant : "A",
    scenario: scenario in scenarios ? scenario : ("datos" as Scenario),
    view: ["viendo", "ultimos", "buscar", "cuenta"].includes(view) ? view : ("viendo" as View),
    slug: params.get("anime"),
    query: params.get("q") ?? "",
  };
}
type Location = ReturnType<typeof readUrl>;

export function useProto() {
  const [at, setAt] = useState<Location>(readUrl);
  const [saved, setFollows] = useState(initialFollows);
  const [verifying, setVerifying] = useState(false);

  const go = (change: Partial<Location>) => {
    const next = { ...at, ...change };
    const params = new URLSearchParams({
      variant: next.variant,
      escenario: next.scenario,
      pantalla: next.view,
    });
    if (next.slug) params.set("anime", next.slug);
    if (next.query) params.set("q", next.query);
    history.pushState(null, "", `?${params}`);
    setAt(next as Location);
  };

  useEffect(() => {
    const onPop = () => setAt(readUrl());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const empty = at.scenario === "vacio";
  const follows = empty ? {} : saved;
  const watching = useMemo(() => animes.filter((anime) => anime.slug in follows), [follows]);

  return {
    ...at,
    go,
    openAnime: (anime: Anime) => go({ slug: anime.slug }),
    closeAnime: () => go({ slug: null }),
    anime: findAnime(at.slug),
    loading: at.scenario === "cargando",
    broken: at.scenario === "error",
    revision: revisions[at.scenario],
    follows,
    watching,
    latest: empty ? [] : latest,
    results: at.query ? searchAnimes(at.query) : null,
    follow(slug: string, start: number) {
      setFollows((all) => ({ ...all, [slug]: start }));
      if (empty) go({ scenario: "datos" });
    },
    unfollow(slug: string) {
      setFollows(({ [slug]: _, ...rest }) => rest);
    },
    verifying,
    openVerification: () => setVerifying(true),
    closeVerification: () => setVerifying(false),
    solveVerification() {
      setVerifying(false);
      go({ scenario: "revisando" });
    },
  };
}
export type Proto = ReturnType<typeof useProto>;

export function nextVariant(current: Variant, step: 1 | -1): Variant {
  return variants[(variants.indexOf(current) + step + variants.length) % variants.length] ?? "A";
}
