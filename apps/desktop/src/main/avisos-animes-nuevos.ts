import { type AnimeNuevo, type FichaRef, fichaKey, maxFichasVistas } from "@rice-anime/shared";
import { z } from "zod";
import { createJsonFile } from "./json-file.ts";

const savedSchema = z.object({
  /**
   * Hasta cuándo se da por visto todo lo que llega: la primera lista tras completarse una Revisión, si el
   * Usuario acaba de llegar a este Dispositivo, o la próxima, si acaba de activar los avisos.
   */
  callaHasta: z.enum(["revision", "lista"]).nullable(),
  /** Las Fichas de los Animes que ya vio, de los que se le avisó o que siguió. Las últimas, al final. */
  vistas: z.array(z.string()),
});

export interface AvisosAnimesNuevosOptions {
  /** Donde este Dispositivo recuerda, para ese Usuario, de cuáles no hay que avisar. */
  file: string;
  /** "Avisar de Animes nuevos". */
  isEnabled(): boolean;
  /** El Usuario tiene la ventana delante, así que ya los ve. */
  isInFront(): boolean;
  notify(title: string, body: string): void;
}

/**
 * Decide de qué Animes nuevos se avisa: uno por Revisión como máximo, y una sola vez de cada Anime en este
 * Dispositivo, aunque después sea otra su Ficha.
 */
export function createAvisosAnimesNuevos(options: AvisosAnimesNuevosOptions) {
  const saved = createJsonFile(options.file, savedSchema, { callaHasta: "revision", vistas: [] });
  /** Se completó una Revisión, y todavía no se conoce la lista que dejó. */
  let isRevisionPending = false;

  /** Recuerda esas Fichas. Solo escribe si cambia algo. */
  function remember(fichas: FichaRef[], callaHasta = saved.get().callaHasta) {
    const before = saved.get();
    const vistas = [...new Set([...before.vistas, ...fichas.map(fichaKey)])];
    if (vistas.length === before.vistas.length && callaHasta === before.callaHasta) return;
    try {
      saved.set({ callaHasta, vistas: vistas.slice(-maxFichasVistas) });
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

    /** Llegó una lista. Una carga que falló no cuenta. */
    listed(animes: AnimeNuevo[]) {
      const { callaHasta, vistas } = saved.get();
      const isRevision = isRevisionPending;
      isRevisionPending = false;
      const known = new Set(vistas);
      const isKnown = ({ fichas, isRestored }: AnimeNuevo) =>
        isRestored || fichas.some((ficha) => known.has(fichaKey(ficha)));
      const isSeen = callaHasta !== null || !options.isEnabled() || options.isInFront();
      // De los que trae una Revisión sin terminar se avisa cuando se complete. De los que ya vio se
      // recuerdan todas sus Fichas: mañana puede quedarle solo la que hoy es nueva.
      remember(
        fichasOf(isSeen || isRevision ? animes : animes.filter(isKnown)),
        callaHasta === "revision" && !isRevision ? callaHasta : null,
      );
      if (isSeen || !isRevision) return;
      const nuevos = animes.filter((anime) => !isKnown(anime));
      // Ya están guardados: si la app se cierra aquí, no se repite.
      if (nuevos.length > 0) options.notify(...avisoText(nuevos));
    },

    /** El Usuario los tiene delante, los sigue o los descartó: ya los conoce. */
    seen: (animes: Pick<AnimeNuevo, "fichas">[]) => remember(fichasOf(animes)),

    /** Se activaron los avisos. Lo que llegó mientras tanto, se sepa ya o no, se da por visto. */
    enabled: () => remember([], saved.get().callaHasta ?? "lista"),
  };
}

interface AjusteDeAvisosOptions {
  file: string;
  /** Estaba apagado, y el Usuario lo encendió. */
  onEnabled(): void;
}

/** "Avisar de Animes nuevos": encendido si no se dice otra cosa, y para todos los Usuarios de esta PC. */
export function createAjusteDeAvisos({ file, onEnabled }: AjusteDeAvisosOptions) {
  const saved = createJsonFile(file, z.object({ animesNuevos: z.boolean() }), {
    animesNuevos: true,
  });
  const isEnabled = () => saved.get().animesNuevos;
  return {
    isEnabled,
    setEnabled(enabled: boolean) {
      if (enabled === isEnabled()) return;
      try {
        saved.set({ animesNuevos: enabled });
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
