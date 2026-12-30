import { candidataReadDelayMs, type SitioId } from "@rice-anime/shared";
import { useEffect, useRef, useState } from "react";
import type { AnimeEncontrado, AnimeVisto, Pedido, SitioReading } from "../../shared/sitios.ts";

type Lectura = SitioReading<AnimeVisto | null>;

/**
 * Las Fichas de un Sitio entre las que elegir: las que da una búsqueda, la elegida y lo que se leyó de cada
 * una. Empieza buscando `title`.
 */
export function useCandidatas(sitio: SitioId, title: string) {
  /** `null` mientras no termina. */
  const [found, setFound] = useState<SitioReading<AnimeEncontrado[]> | null>(null);
  const [picked, setPicked] = useState<AnimeEncontrado | null>(null);
  /** Por `slug`. La que ya se leyó no se vuelve a leer. */
  const [lecturas, setLecturas] = useState<ReadonlyMap<string, Lectura>>(new Map());
  const latest = useRef({ search: 0, text: title });
  /** El `slug` de la que no se pudo leer y se vuelve a elegir. */
  const retried = useRef<string | null>(null);

  async function search(text: string, pedido: Pedido = {}) {
    const search = latest.current.search + 1;
    latest.current = { search, text };
    setPicked(null);
    setFound(null);
    const reading = await window.riceAnime
      .searchCandidatas(sitio, text, pedido)
      .catch(() => ({ status: "unresponsive" }) as const);
    // Si mientras tanto se buscó otra cosa, este resultado ya no interesa.
    if (latest.current.search === search) setFound(reading);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: la primera búsqueda se hace una sola vez, al abrir.
  useEffect(() => {
    search(title);
    return () => {
      latest.current.search += 1;
      window.riceAnime.cancelCandidatas();
    };
  }, []);

  const slug = picked?.slug;
  const isDone = slug === undefined || lecturas.has(slug);
  useEffect(() => {
    if (slug === undefined || isDone) return;
    let isCurrent = true;
    const timer = setTimeout(async () => {
      const lectura = await window.riceAnime
        .readCandidata({ sitio, slug }, { isRetry: retried.current === slug })
        .catch((): Lectura => ({ status: "unresponsive" }));
      // Lo leído sirve aunque ya esté elegida otra; un fallo, no.
      if (lectura.status === "cancelled" || (!isCurrent && lectura.status !== "read")) return;
      setLecturas((all) => new Map(all).set(slug, lectura));
    }, candidataReadDelayMs);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [sitio, slug, isDone]);

  /** Elige una. Si no se pudo leer, se vuelve a intentar. */
  function pick(candidata: AnimeEncontrado) {
    const lectura = lecturas.get(candidata.slug);
    retried.current = lectura && lectura.status !== "read" ? candidata.slug : null;
    setPicked(candidata);
    setLecturas(
      (all) =>
        new Map(
          [...all].filter(([slug, { status }]) => slug !== candidata.slug || status === "read"),
        ),
    );
  }

  return {
    found,
    search: (text: string) => search(text),
    /** Repite la búsqueda que falló. */
    retry: () => search(latest.current.text, { isRetry: true }),
    picked,
    pick,
    /** Lo leído de la elegida; `null` mientras no termina. */
    lectura: slug === undefined ? null : (lecturas.get(slug) ?? null),
  };
}
