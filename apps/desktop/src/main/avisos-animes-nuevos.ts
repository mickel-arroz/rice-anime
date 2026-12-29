import {
  type AnimeNuevo,
  type FichaRef,
  fichaKey,
  maxFichasVistas,
  type VistoEnIndice,
} from "@rice-anime/shared";
import { z } from "zod";
import { findVisto } from "../shared/vistos.ts";
import { createJsonFile } from "./json-file.ts";

const savedSchema = z.object({
  /** El Usuario acaba de llegar a este Dispositivo: la primera lista tras completarse una Revisión ya estaba. */
  isFirstTime: z.boolean(),
  /** Cuándo estaban encendidos los avisos al llegar la última lista, como `enabledAt` del ajuste. */
  enabledAt: z.number().nullable(),
  /** Las Fichas de los Animes que ya vio, de los que se le avisó o que siguió. Las últimas, al final. */
  vistas: z.array(z.string()),
});

type Recordado = z.infer<typeof savedSchema>;

export interface AvisosAnimesNuevosOptions {
  /** Donde este Dispositivo recuerda, para ese Usuario, de cuáles no hay que avisar. */
  file: string;
  ajuste: Pick<AjusteDeAvisos, "isEnabled" | "enabledAt">;
  /** El Usuario tiene la ventana delante, así que ya los ve. */
  isInFront(): boolean;
  notify(title: string, body: string): void;
}

/**
 * Decide de qué Animes nuevos se avisa: uno por Revisión como máximo, y una sola vez de cada Anime en este
 * Dispositivo, aunque después sea otra su Ficha.
 */
export function createAvisosAnimesNuevos(options: AvisosAnimesNuevosOptions) {
  const { ajuste } = options;
  const saved = createJsonFile(options.file, savedSchema, {
    ...{ isFirstTime: true, enabledAt: ajuste.enabledAt(), vistas: [] },
  });
  /** Se completó una Revisión, y todavía no se conoce la lista que dejó. */
  let isRevisionPending = false;

  /** Recuerda esas Fichas, y lo que cambie de lo demás. Solo escribe si hay algo distinto. */
  function remember(fichas: FichaRef[], next: Omit<Recordado, "vistas"> = saved.get()) {
    const before = saved.get();
    const vistas = [...new Set([...before.vistas, ...fichas.map(fichaKey)])];
    const { isFirstTime, enabledAt } = next;
    const isSame = isFirstTime === before.isFirstTime && enabledAt === before.enabledAt;
    if (isSame && vistas.length === before.vistas.length) return;
    try {
      saved.set({ isFirstTime, enabledAt, vistas: vistas.slice(-maxFichasVistas) });
    } catch (error) {
      // Mientras la app siga abierta lo sabe. Como mucho, se repite un aviso la próxima vez.
      console.error("No se pudo recordar qué Animes nuevos ya se vieron:", error);
    }
  }

  const fichasOf = (animes: Pick<AnimeNuevo, "fichas">[]) => animes.flatMap(({ fichas }) => fichas);

  return {
    /** Se completó una Revisión, aquí o en otro Dispositivo. Lo suyo llega con la próxima lista. */
    revisionCompleted() {
      isRevisionPending = true;
    },

    /**
     * Llegó una lista. Una carga que falló no cuenta. De un Visto no se avisa: ya lo conoce. Mientras no se sabe
     * cuáles son (`null`), los avisos esperan a la próxima lista.
     */
    listed(animes: AnimeNuevo[], vistosDelUsuario: VistoEnIndice[] | null) {
      const { isFirstTime, vistas, ...before } = saved.get();
      const known = new Set(vistas);
      const isKnown = ({ fichas, isRestored }: AnimeNuevo) =>
        isRestored ||
        fichas.some((ficha) => known.has(fichaKey(ficha))) ||
        findVisto(vistosDelUsuario, fichas) !== undefined;
      // Encendidos desde la última lista: lo que llegó mientras tanto, se sepa ya o no, se da por visto.
      const enabledAt = ajuste.enabledAt();
      const isMuted = isFirstTime || !ajuste.isEnabled() || enabledAt !== before.enabledAt;
      const isSeen = isMuted || options.isInFront();
      if (!isSeen && !vistosDelUsuario) return;
      const isRevision = isRevisionPending;
      isRevisionPending = false;
      // De los que trae una Revisión sin terminar se avisa cuando se complete. De los que ya vio se
      // recuerdan todas sus Fichas: mañana puede quedarle solo la que hoy es nueva.
      remember(fichasOf(isSeen || isRevision ? animes : animes.filter(isKnown)), {
        isFirstTime: isFirstTime && !isRevision,
        enabledAt,
      });
      if (isSeen || !isRevision) return;
      const nuevos = animes.filter((anime) => !isKnown(anime));
      // Ya están guardados: si la app se cierra aquí, no se repite.
      if (nuevos.length > 0) options.notify(...avisoText(nuevos));
    },

    /** El Usuario los tiene delante, los sigue o los descartó: ya los conoce. */
    seen: (animes: Pick<AnimeNuevo, "fichas">[]) => remember(fichasOf(animes)),
  };
}

interface AjusteDeAvisosOptions {
  file: string;
  /** Estaba apagado, y el Usuario lo encendió. */
  onEnabled(): void;
}

type AjusteDeAvisos = ReturnType<typeof createAjusteDeAvisos>;

/** "Avisar de Animes nuevos": encendido si no se dice otra cosa, y para todos los Usuarios de esta PC. */
export function createAjusteDeAvisos({ file, onEnabled }: AjusteDeAvisosOptions) {
  const saved = createJsonFile(
    file,
    z.object({ animesNuevos: z.boolean(), enabledAt: z.number().nullable() }),
    { animesNuevos: true, enabledAt: null },
  );
  const isEnabled = () => saved.get().animesNuevos;
  /** Cuándo lo encendió el Usuario por última vez. `null` si nunca lo tocó. */
  const enabledAt = () => saved.get().enabledAt;
  return {
    isEnabled,
    enabledAt,
    setEnabled(enabled: boolean) {
      if (enabled === isEnabled()) return;
      try {
        saved.set({ animesNuevos: enabled, enabledAt: enabled ? Date.now() : enabledAt() });
      } catch (error) {
        // Vale hasta que se cierre la app.
        console.error("No se pudo recordar si se avisa de los Animes nuevos:", error);
      }
      if (enabled) onEnabled();
    },
  };
}

/** El título y el texto, con los nombres de los más nuevos. */
function avisoText(animes: AnimeNuevo[]): [title: string, body: string] {
  const [first = "", second = ""] = animes.map(({ title }) => title);
  const count = animes.length;
  if (count === 1) return ["Anime nuevo", first];
  const body = count === 2 ? `${first} y ${second}` : `${first}, ${second} y ${count - 2} más`;
  return [`${count} Animes nuevos`, body];
}
