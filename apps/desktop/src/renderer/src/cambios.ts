import { type FichaRef, fichaKey } from "@rice-anime/shared";
import { useState } from "react";

/** Un cambio de un Anime que se está guardando, o que no se pudo guardar. `T` es lo que cambia de él. */
export interface Cambio<T> {
  ficha: FichaRef;
  title: string;
  /** Con lo que hay así, o sin nada, el cambio está hecho. */
  isDone: (one: T | undefined) => boolean;
  status: "saving" | "failed";
}

/** Los cambios que hace el Usuario, uno por Ficha. `find` dice cómo está ahora lo que cambian. */
export function useCambios<T, C extends Cambio<T>>(find: (ficha: FichaRef) => T | undefined) {
  const [changes, setChanges] = useState<ReadonlyMap<string, C>>(new Map());

  const setChange = (ficha: FichaRef, change: C | null) =>
    setChanges((current) => {
      const next = new Map(current);
      if (change) next.set(fichaKey(ficha), change);
      else next.delete(fichaKey(ficha));
      return next;
    });

  /** El cambio en curso o fallido de una Ficha. Un fallo que al final sí se guardó no cuenta. */
  function changeOf(ficha: FichaRef) {
    const change = changes.get(fichaKey(ficha));
    return change?.status === "failed" && change.isDone(find(ficha)) ? undefined : change;
  }

  return {
    changeOf,
    /** Lo guarda. Devuelve si se pudo. */
    async save(change: Omit<C, "status">, send: () => Promise<boolean>) {
      const withStatus = (status: C["status"]) => ({ ...change, status }) as C;
      setChange(change.ficha, withStatus("saving"));
      const saved = await send().catch(() => false);
      setChange(change.ficha, saved ? null : withStatus("failed"));
      return saved;
    },
    /** Los que no se pudieron guardar. */
    failures: [...changes.values()].filter(({ ficha }) => changeOf(ficha)?.status === "failed"),
    /** El Usuario ya vio que uno falló. */
    dismissFailure(ficha: FichaRef) {
      if (changes.get(fichaKey(ficha))?.status === "failed") setChange(ficha, null);
    },
  };
}
