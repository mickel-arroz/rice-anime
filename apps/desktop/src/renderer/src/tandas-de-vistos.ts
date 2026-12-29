import {
  maxVistosPorPeticion,
  type OrdenDeVistos,
  type TandaDeVistos,
  vistosPorTanda,
} from "@rice-anime/shared";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { VistosState } from "../../shared/vistos.ts";
import type { FiltrosDeVistos } from "./filtros-de-vistos.ts";

interface TandasOptions extends FiltrosDeVistos {
  /** `null` mientras no se sabe. */
  orden: OrdenDeVistos | null;
  /** Lo que se sabe de todos. */
  indice: Pick<VistosState, "vistos" | "version">;
  offline: boolean;
}

/** Lo que se está pidiendo: los primeros, otra tanda, o los que ya se ven, porque algo cambió. */
type Pidiendo = "first" | "more" | "update";

interface Estado {
  /** De qué orden y filtros es. */
  de: string;
  /** Los que hay hasta ahora, seguidos y sin repetir, o `null` si todavía ninguno. */
  lista: TandaDeVistos | null;
  pidiendo: Pidiendo | null;
  /** Lo último falló. No se vuelve a pedir hasta que el Usuario lo diga o vuelva la conexión. */
  failed: boolean;
}

/** Las veces que se empieza otra vez porque algo cambió mientras se leía. */
const maxRestarts = 3;

/**
 * La lista "Vistos", que llega de la API de tanda en tanda: solo la primera, y las que se pidan con `loadMore`. Se
 * hace una petición a la vez. Si los Vistos cambian, pone al día los que ya se ven, sin quitarlos mientras.
 */
export function useTandasDeVistos(options: TandasOptions) {
  const { orden, calificaciones, tipos, indice, offline } = options;
  const de = [orden, ...calificaciones, ...tipos].join();
  const [saved, setEstado] = useState<Estado | null>(null);
  /** Lo de otro orden u otros filtros ya no vale. */
  const estado: Estado =
    saved?.de === de ? saved : { de, lista: null, pidiendo: "first", failed: false };
  const { lista, pidiendo, failed } = estado;
  /** La última lectura que empezó: lo que traigan las demás se descarta. */
  const current = useRef<symbol>(undefined);

  /** Pide desde `from`, o desde el principio, hasta tener `wanted` o que no haya más. */
  async function leer(kind: Pidiendo, from: TandaDeVistos | null, wanted: number) {
    if (!orden) return;
    const own = Symbol(kind);
    current.current = own;
    setEstado({ de, lista: kind === "first" ? null : lista, pidiendo: kind, failed: false });
    let got = from;
    let restarts = 0;
    while (!got || (got.vistos.length < wanted && got.siguen > 0)) {
      const last = got?.vistos.at(-1);
      const missing = wanted - (got?.vistos.length ?? 0);
      const leida = await window.riceAnime
        .getTandaDeVistos({
          ...{ orden, calificaciones: [...calificaciones], tipos: [...tipos] },
          cuantos: Math.min(missing, maxVistosPorPeticion),
          ...(got &&
            last && { despues: { sitio: last.sitio, slug: last.slug }, version: got.version }),
        })
        .catch(() => ({ status: "failed" }) as const);
      if (current.current !== own) return;
      if (leida.status === "read") {
        got = { ...leida.tanda, vistos: [...(got?.vistos ?? []), ...leida.tanda.vistos] };
      } else if (leida.status === "changed" && restarts < maxRestarts) {
        // Algo cambió desde la anterior: seguir podría repetir alguno, o saltárselo.
        restarts++;
        got = null;
      } else {
        return setEstado({ de, lista, pidiendo: null, failed: true });
      }
    }
    setEstado({ de, lista: got, pidiendo: null, failed: false });
  }

  const shown = lista?.vistos.length ?? 0;
  const update = () => leer("update", null, Math.max(shown, vistosPorTanda));
  /** Sin ninguno, no hay nada que pedir. */
  const isEmpty = indice.vistos?.length === 0;
  /** Hay algo más nuevo que lo que se ve. */
  const isOutdated = !isEmpty && lista !== null && indice.version > lista.version;

  const start = useEffectEvent(() => void leer("first", null, vistosPorTanda));
  // biome-ignore lint/correctness/useExhaustiveDependencies: otro orden u otros filtros empiezan de cero.
  useEffect(() => {
    if (orden && !isEmpty) start();
  }, [de, orden, isEmpty]);
  useEffect(
    () => () => {
      current.current = undefined;
    },
    [],
  );

  /** La versión por la que ya se puso al día: por cada una se intenta una sola vez. */
  const attempted = useRef(0);
  const putUpToDate = useEffectEvent(() => {
    if (attempted.current === indice.version) return;
    attempted.current = indice.version;
    update();
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: puede cambiar otra vez mientras se pide.
  useEffect(() => {
    if (isOutdated && !pidiendo) putUpToDate();
  }, [indice.version, isOutdated, pidiendo]);

  function retry() {
    if (!lista) leer("first", null, vistosPorTanda);
    else if (isOutdated) update();
    else leer("more", lista, shown + vistosPorTanda);
  }
  const retryIfFailed = useEffectEvent(() => {
    if (failed) retry();
  });
  useEffect(() => {
    if (!offline) retryIfFailed();
  }, [offline]);

  return {
    lista,
    pidiendo,
    failed,
    /** Pide la siguiente tanda, si la hay y no se está pidiendo nada. */
    loadMore() {
      if (lista && lista.siguen > 0 && !pidiendo && !failed) {
        leer("more", lista, shown + vistosPorTanda);
      }
    },
    retry,
  };
}
