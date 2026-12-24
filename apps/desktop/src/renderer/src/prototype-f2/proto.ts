// PROTOTIPO. Estado en memoria. La pantalla vive en el `#` de la URL, para que también funcione con file://.
import { useEffect, useMemo, useState } from "react";
import { type Anime, animes, findAnime, latest, searchAnimes } from "./data.ts";
import { type Scenario, type ScenarioInfo, scenarios } from "./notices.ts";

const initialFollows: Record<string, number> = {
  "faro-de-sal": 9,
  "los-mil-mares": 1120,
  "kitsune-express": 1,
  "club-de-astronomia": 25,
  "acero-y-ciruelo": 14,
};

function readUrl() {
  const params = new URLSearchParams(location.hash.slice(1));
  const scenario = params.get("escenario") ?? "";
  return {
    scenario: Object.hasOwn(scenarios, scenario) ? (scenario as Scenario) : ("datos" as Scenario),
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
    const params = new URLSearchParams({ escenario: next.scenario });
    if (next.slug) params.set("anime", next.slug);
    if (next.query) params.set("q", next.query);
    location.hash = String(params);
    setAt(next);
  };

  useEffect(() => {
    const onHash = () => setAt(readUrl());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const empty = at.scenario === "vacio";
  const follows = empty ? {} : saved;
  const watching = useMemo(() => animes.filter((anime) => anime.slug in follows), [follows]);
  const info: ScenarioInfo = scenarios[at.scenario];

  return {
    ...at,
    go,
    info,
    openAnime: (anime: Anime) => go({ slug: anime.slug }),
    closeAnime: () => go({ slug: null }),
    anime: findAnime(at.slug),
    loading: at.scenario === "cargando",
    offline: at.scenario === "sinapi",
    minimized: at.scenario === "notificacion",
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
    retry: () => go({ scenario: "datos" }),
    verifying,
    openVerification() {
      setVerifying(true);
      if (at.scenario === "notificacion") go({ scenario: "verificacion" });
    },
    closeVerification: () => setVerifying(false),
    solveVerification() {
      setVerifying(false);
      go({ scenario: "revisando" });
    },
  };
}
export type Proto = ReturnType<typeof useProto>;
