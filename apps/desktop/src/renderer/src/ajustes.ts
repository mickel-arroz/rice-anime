import type { Dispositivo } from "@rice-anime/shared";
import { useCallback, useEffect, useState } from "react";
import type { CarpetaChoice } from "../../shared/ajustes.ts";
import type { AutostartChange } from "../../shared/autostart.ts";
import type { BandejaState } from "../../shared/bandeja.ts";
import type { Orden } from "../../shared/seguimientos.ts";
import type { OrdenDeVistos } from "../../shared/vistos.ts";
import { choiceRejection } from "./messages.ts";
import { useMainState } from "./useMainState.ts";

/** La Carpeta raíz, o `null` si no se ha elegido. `undefined` mientras se comprueba en el disco. */
export const useCarpetaRaiz = () =>
  useMainState(window.riceAnime.onCarpetaRaizChange, window.riceAnime.getCarpetaRaiz, undefined);

/** La bandeja del sistema, o `null` mientras se pregunta. */
export function useBandeja() {
  const [bandeja, setBandeja] = useState<BandejaState | null>(null);
  useEffect(() => {
    window.riceAnime.getBandeja().then(setBandeja);
  }, []);
  return {
    bandeja,
    /** El Usuario ya leyó el aviso. */
    dismissNotice() {
      window.riceAnime.dismissBandejaNotice();
      setBandeja((known) => known && { ...known, isNoticePending: false });
    },
  };
}

/** "Iniciar con el sistema", como está en el sistema: el Usuario también puede cambiarlo ahí. */
export function useAutostart() {
  /** `null` mientras se pregunta. */
  const [isEnabled, setEnabled] = useState<boolean | null>(null);
  const [isSaving, setSaving] = useState(false);
  /** El último cambio que no se hizo, y por qué. */
  const [failed, setFailed] = useState<{
    enabled: boolean;
    problem: Exclude<AutostartChange, "saved">;
  } | null>(null);

  const read = useCallback(async () => setEnabled(await window.riceAnime.getAutostart()), []);

  useEffect(() => {
    read();
    // Puede volver de los ajustes del sistema.
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, [read]);

  return {
    isEnabled,
    isSaving,
    /** Deja de contar si al final el sistema quedó como se pidió. */
    problem: failed && failed.enabled !== isEnabled ? failed.problem : null,
    async toggle() {
      const enabled = !isEnabled;
      setSaving(true);
      const change = await window.riceAnime.setAutostart(enabled).catch(() => "failed" as const);
      await read();
      setFailed(change === "saved" ? null : { enabled, problem: change });
      setSaving(false);
    },
  } as const;
}

/** "Avisar de Animes nuevos". */
export function useAvisosDeAnimesNuevos() {
  /** `null` mientras se pregunta. */
  const [isEnabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    window.riceAnime.getAvisosDeAnimesNuevos().then(setEnabled);
  }, []);
  return {
    isEnabled,
    toggle() {
      setEnabled(!isEnabled);
      window.riceAnime.setAvisosDeAnimesNuevos(!isEnabled);
    },
  };
}

/** Cómo se ordena una lista en esta PC. `read` es siempre la misma función. */
function useOrdenGuardado<T extends string>(read: () => Promise<T>, save: (orden: T) => void) {
  /** `null` mientras se pregunta. */
  const [orden, setOrden] = useState<T | null>(null);
  useEffect(() => {
    read().then(setOrden);
  }, [read]);
  return {
    orden,
    setOrden(next: T) {
      setOrden(next);
      save(next);
    },
  };
}

/** Cómo se ordena "Estoy viendo". */
export const useOrden = () =>
  useOrdenGuardado<Orden>(window.riceAnime.getOrden, window.riceAnime.setOrden);

/** Cómo se ordena "Vistos". */
export const useOrdenDeVistos = () =>
  useOrdenGuardado<OrdenDeVistos>(
    window.riceAnime.getOrdenDeVistos,
    window.riceAnime.setOrdenDeVistos,
  );

/**
 * Los ajustes de esta PC, sus cambios en curso y cómo terminó el último. `lastChoice` es la carpeta que
 * se acaba de elegir fuera de Ajustes, si la hay.
 */
export function useAjustes(dispositivo: Dispositivo, lastChoice: CarpetaChoice | null) {
  const carpeta = useCarpetaRaiz();
  const isDownloading = dispositivo.downloadsSince !== null;
  const [isSaving, setSaving] = useState(false);
  /** El valor que no se pudo guardar. */
  const [failed, setFailed] = useState<boolean | null>(null);
  const [choice, setChoice] = useState(lastChoice);

  /** Abre el selector del sistema. Devuelve si quedó elegida una carpeta. */
  async function choose() {
    const next = await window.riceAnime.chooseCarpetaRaiz();
    // Cancelar deja todo como estaba, también lo que se decía de la anterior.
    if (next.status !== "cancelled") setChoice(next);
    return next.status === "chosen";
  }

  async function save(enabled: boolean) {
    setSaving(true);
    const change = await window.riceAnime.setDownloads(enabled).catch(() => "failed" as const);
    setSaving(false);
    setFailed(change === "failed" ? enabled : null);
    return change;
  }

  return {
    carpeta,
    isDownloading,
    isSaving,
    /** No se pudo activar (`on`) o desactivar (`off`). Un fallo que al final sí se guardó no cuenta. */
    failure: failed === null || failed === isDownloading ? null : failed ? "on" : "off",
    choice,
    choose,
    /** Lo activa o lo desactiva. Sin una Carpeta raíz que sirva, antes la pide. */
    async toggle() {
      const enabled = !isDownloading;
      if ((await save(enabled)) === "no-folder" && (await choose())) await save(enabled);
    },
  } as const;
}

/** "Cambiar carpeta" desde una Descarga, y por qué no sirve la que se eligió. */
export function useFolderChoice(system: string) {
  const [choice, setChoice] = useState<CarpetaChoice | null>(null);
  const rejection = choice?.status === "rejected" ? choiceRejection(choice, system) : null;
  return {
    rejection: rejection && `${rejection.title}. ${rejection.text}`,
    /** Devuelve si quedó elegida otra. */
    async chooseFolder() {
      const next = await window.riceAnime.chooseCarpetaRaiz();
      setChoice(next);
      return next.status === "chosen";
    },
  };
}
