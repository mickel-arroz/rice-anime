import type { FichaUpload, InicioUpload, ListedEpisodios, Sitio } from "@rice-anime/shared";
import type { EpisodioRef } from "../../shared/descargas.ts";
import type { AnimeProgress, PaginaDeBusqueda, Relacionado } from "../../shared/sitios.ts";

/**
 * Lo que hay que saber de un Sitio: qué páginas tiene, cómo se leen y qué tiene de particular. No abre
 * nada: de cargar las páginas, esperar la Verificación anti-bots y todo lo demás se ocupa la app, igual
 * para todos. Para añadir otro se escribe su adaptador y se pone en `adapters.ts`.
 */
export interface SitioAdapter {
  sitio: Sitio;
  /** ¿Es su Verificación anti-bots, en vez de lo que se le pidió? */
  isVerificationPage(page: Page): boolean;

  /**
   * Una página de los Animes con ese nombre, desde la 1; ninguno es una lista vacía. `null` si el texto no
   * tiene nada que buscar, o si el Sitio no los reparte en páginas y se pide otra.
   */
  search(text: string, page: number): Lectura<PaginaDeBusqueda> | null;
  /**
   * Lo que dice su página de inicio: los Últimos agregados, en su orden y sin repetir ninguno, que nunca son
   * una lista vacía, y los Animes nuevos que se saben con ella. Que no traiga estos no es un fallo del
   * Sitio: se registra, y es una lista vacía.
   */
  inicio(): Lectura<InicioUpload>;
  /** El último Episodio que publicó de cada Anime en emisión. `null` si el Sitio no lo dice. */
  horario(): Lectura<Horario> | null;
  /** Lo que dice la página de un Anime. `null` si el Sitio no lo tiene. */
  anime(slug: string, options: AnimeOptions): Lectura<AnimeLeido | null>;
  /**
   * Los Servidores de video de un Episodio, en el orden de la página. Solo los que la app puede usar, y
   * nunca los de una versión doblada: los demás los descarta el adaptador. Sin ninguno, o sin el Episodio,
   * es una lista vacía.
   */
  servidores(episodio: Omit<EpisodioRef, "sitio">): Lectura<ServidoresLeidos>;

  /** Cómo se abren sus propios reproductores, los que traen `tab`. `null` si no tiene. */
  ownPlayers: OwnPlayers | null;
}

/** Una página de un Sitio y lo que se saca de ella. */
export interface Lectura<T> {
  /** Desde la raíz del Sitio. */
  path: string;
  /** Falla con `PageChangedError` si no la entiende. */
  read(page: OpenPage): T | Promise<T>;
}

export interface AnimeOptions {
  /**
   * La lista que ya está en el Catálogo. Con ella se leen solo los Episodios que van después o, si no
   * cuadra con la del Sitio, todos.
   */
  known: ListedEpisodios | null;
  /** Hace falta para la fecha del último Episodio y, si el Sitio la da, la prevista del siguiente. `null` si no se leyó. */
  horario: Horario | null;
  /** Solo hace falta si la lista llega por partes. */
  onProgress(progress: AnimeProgress): void;
}

/** Un género más largo no es un género: la página cambió. */
export const maxGeneroLength = 40;

export interface AnimeLeido {
  /** Lo que se guarda en el Catálogo, con sus Episodios de menor a mayor. */
  ficha: FichaUpload;
  /** Solo se muestran, igual que los relacionados. */
  generos: string[];
  relacionados: RelacionadosLeidos;
}

/** Los Animes que la página de otro dice que están relacionados con él, en su orden. */
export interface RelacionadosLeidos {
  /** Cuándo se estrenó el de la página, como "2014-07-05". `null` si el Sitio no lo dice. */
  startDate: string | null;
  animes: RelacionadoLeido[];
}

export interface RelacionadoLeido extends Omit<Relacionado, "year"> {
  startDate: string | null;
  /** El de la página lo continúa. `relacion` lo dice como lo escribe el Sitio, que es para leerlo. */
  isPrecuela: boolean;
}

/** Por el slug de cada Anime. */
export type Horario = ReadonlyMap<string, UltimoPublicado>;

export interface UltimoPublicado {
  number: number;
  /** En UTC. */
  publishedAt: string;
}

/** Una página de un Sitio tal como llegó. Es contenido no confiable. */
export interface Page {
  status: number;
  html: string;
  /** Cloudflare marcó la respuesta como un reto. Hace falta en las que no son una página. */
  isVerification?: boolean;
}

/** Una página abierta, que todavía puede pedirle datos al Sitio. */
export interface OpenPage extends Page {
  /** Envía un formulario a otra ruta del Sitio, como lo haría la propia página. */
  post(path: string, fields: Record<string, string>): Promise<Page>;
}

/** El Sitio cambió su página y su adaptador ya no la entiende: hace falta una versión nueva. */
export class PageChangedError extends Error {
  override name = "PageChangedError";
}

/** Los Servidores de video de un Episodio, o `dubbed-only` si el Sitio lo tiene, pero solo doblado. */
export type ServidoresLeidos = Servidor[] | "dubbed-only";

/** Un Servidor de video de un Episodio, con su reproductor. */
export interface Servidor {
  /** Como lo escribe el Sitio. Puede repetirse en un mismo Episodio, con otra URL. */
  name: string;
  playerUrl: string;
  /** Lo que pesa el Episodio, más o menos, si el Sitio lo dice. */
  sizeBytes: number | null;
  /**
   * Cuál es su botón, si el reproductor es del propio Sitio: solo funciona dentro de la página del
   * Episodio. `null` en los de otras webs.
   */
  tab: string | null;
}

export interface OwnPlayers {
  /** Donde están, que es lo que enseña su iframe. */
  path: string;
  /** El selector del botón que abre uno, en la página del Episodio. */
  buttonOf(tab: string): string;
}

/** Con qué se comparan los nombres de los Servidores de video: cada Sitio los escribe a su manera. */
export const servidorKey = (name: string) => name.toLowerCase();

/**
 * La sesión del navegador que usa un Sitio, donde queda la Verificación anti-bots ya pasada. Cambiarla
 * obliga a pasarla otra vez.
 */
export const partitionOf = ({ id }: Sitio) => `persist:${id}`;
