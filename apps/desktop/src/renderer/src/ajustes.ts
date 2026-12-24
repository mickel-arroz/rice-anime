import type { Dispositivo } from "@rice-anime/shared";
import { useEffect, useState } from "react";
import type { CarpetaChoice } from "../../shared/ajustes.ts";
import type { BandejaState } from "../../shared/bandeja.ts";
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
